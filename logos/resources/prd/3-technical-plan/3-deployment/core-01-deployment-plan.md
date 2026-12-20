# core-01-deployment-plan

## 一、部署目标
- npm 包：发布 `@miniidealab/openlogos`。
- 发布入口：统一采用 `git tag vX.Y.Z`，由 GitHub Actions 在 tag 推送后自动执行 npm publish，并创建对应 GitHub Release。
- 插件模板：随 npm 包打包 Claude Code、OpenCode、Codex 模板。
- 官网：构建 `website/` 并部署到 Cloudflare Pages。

## 二、部署拓扑
```mermaid
graph TB
    Repo[Git Repository] --> Tag[vX.Y.Z tag push]
    Tag --> CI[GitHub Actions]
    CI --> CLI[cli package]
    Repo --> Website[Astro website]
    CLI --> NPM[npm registry]
    CI --> Release[GitHub Release]
    Website --> Pages[Cloudflare Pages]
```

## 三、环境变量与密钥
- npm 发布令牌由发布环境持有，不提交仓库。
- Cloudflare Pages 发布凭据由平台或本地环境持有。

## 四、构建与发布命令
- CLI 构建：`cd cli && npm run build`
- CLI 测试：`cd cli && npm test`
- CLI 打包验证：`cd cli && npm pack`
- 官网发布数据生成：`cd website && npm run generate:releases`
- 官网构建：`cd website && npm run build`
- 官网部署：`cd website && npm run deploy`
- CLI 发布入口：更新 `cli/package.json`、`plugin/.claude-plugin/plugin.json`、`CHANGELOG.md` 后提交代码，创建并推送 `vX.Y.Z` tag；GitHub Actions 自动执行 npm publish、创建 GitHub Release，并串联官网 release 数据同步与站点部署。

## 五、数据迁移策略
无业务数据库迁移。

## 六、回滚策略
- npm：通过发布补丁版本回滚。
- 官网：通过 Cloudflare Pages 回滚到上一部署。
- 插件模板：随 npm 包版本回滚。

## 七、部署后检查清单
- `openlogos --version` 可用。
- `openlogos init --locale zh --ai-tool all` 可生成资产。
- 官网核心页面可访问。
- 官网 `/releases` 页面可访问，并展示 npm latest 版本、发布时间和安装命令。
- 官网 `/releases` 页面可访问，并展示英文主摘要、中文原文次级内容，以及英文摘要缺失时的固定回退提示。
- 官网首页存在最近发布动态入口，并能跳转 `/releases`。
- 插件模板包含 Claude Code、OpenCode、Codex 资产。
- `openlogos detect --format json` 与 `openlogos status --format json` 在 launched 项目中可输出 `modules[]` 与 launched 生命周期，即使 `logos-project.yaml` 存在可恢复解析错误也不应回退成 `initial`。
- tag 发版一致性检查：发布完成后，`/releases` 的 latest 版本必须等于本次 tag 版本（去掉 `v` 前缀后的语义化版本号）；不一致则判定本次发布未完成。

## 八、冒烟测试方案
见 `logos/resources/test/smoke/core-smoke-test-cases.md`。

部署进度摘要面板是 CLI 的展示能力，不改变部署拓扑、环境变量或发布命令本身。
但是，本次发布后的检查清单必须增加一项：

- `openlogos status --format json` 能输出 `deployment_progress` 和 `deployment_document`
- `deployment_progress` 只统计当前提案 `tasks.md` 的 `[deploy]` section
- `deployment_document` 必须指向当前提案的 `tasks.md`

## 九、门禁结论
本项目需要发布与部署方案；CLI 发布由 tag 驱动，npm publish 与 GitHub Release 同步生成。部署执行和 smoke 必须由用户明确授权。

## 十、提案级发布决策

本部署方案描述 core 模块具备的发布能力，不表示每个提案都必须发布 npm 包或部署官网。是否执行部署必须以活跃提案的 `## 部署影响` 和 `tasks.md` 的 `[deploy]` section 为准。

判定规则：
1. 文档-only、规格-only、资源索引修正类提案声明无需部署时，不发布 npm 包，不部署 Cloudflare Pages，不运行部署后 smoke。
2. CLI 运行时代码、插件模板、打包配置、官网构建或发布脚本受影响时，提案应声明需要部署，并保留 `[deploy]` section。
3. `openlogos verify` PASS 后，只有提案级 `deployment_required: true` 才能进入部署执行。
4. `openlogos smoke` 只在部署完成且提案级 `smoke_required: true` 时执行。
5. 若 `proposal.md` 与 `[deploy]` section 冲突，先修正提案，不执行部署。
6. CLI 发布时必须保持 `cli/package.json`、`plugin/.claude-plugin/plugin.json`、`CHANGELOG.md` 和 Git tag `vX.Y.Z` 一致，GitHub Release 由同一 tag 自动生成。
7. `openlogos status --format json` 输出的 `deployment_progress` 与 `deployment_document` 仅用于展示当前提案 `tasks.md` 的部署进度，不代表部署拓扑或发布门禁发生变化。

本提案 `deploy-progress-summary-panel` 会修改 CLI 运行时代码，因此后续实现验收通过后需要按本方案构建、测试、打包，并由用户决定是否发布 npm 包。

本提案 `brownfield-adopter` 修改/新增 CLI 运行时代码（新增 `baseline-seed.ts`，并修改 `adopt.ts`、`next.ts`、`status.ts`、`verify.ts`、`project-yaml.ts`、`migrate-lifecycle.ts`）与 Skill/方法论规格，据判定规则第 2 条声明 `deployment_required: true` 并保留 `[deploy]` section。发布后的 `baseline-seed` 是显式可选的 eager seed 加速器；adopt、required 或安全 partial 不再自动派发扫描，默认入口是 change。恢复门通过后 seed 状态只作旁路信息；未终结 journal 无法恢复时必须在读取 resources/index/coverage 前硬报错。回滚走 npm `dist-tag` 回退与对应 tag 回退；legacy provenance/seed 状态迁移须幂等、写前备份、失败可恢复、旧版 CLI 忽略未知字段。部署后 smoke 覆盖显式 seed、三态默认 change、partial 恢复与不可恢复 journal 硬门（SMOKE-core-11/44…48 及本提案新增用例）。

## 十一、官网发布动态构建策略
- 官网构建前必须执行发布数据生成脚本，从 npm registry 读取 `@miniidealab/openlogos` 的 `dist-tags`、`versions` 和 `time`。
- 生成结果写入官网源码可导入的静态 JSON 文件，Astro 页面在构建时读取该文件。
- 正式发版约束：由 tag 触发的发布流程中，发布数据生成失败必须直接失败，不允许回退到历史缓存继续发布。
- 发布数据生成失败时应保留已提交的缓存数据；若缓存不存在，构建应失败，避免官网展示空白或伪造数据。
- 英文 release summary 数据必须与仓库内维护的 bilingual summary 数据同步生成；构建过程中不得临时调用外部翻译服务或 AI 生成英文摘要。
- 中文原文摘要继续从 `CHANGELOG.md` 结构化提取，作为 secondary content 和追溯依据。
- Cloudflare Pages 部署仍以 `website/dist/` 为部署产物，不引入运行时服务端依赖。
- 回滚时通过 Cloudflare Pages 回滚到上一部署；如发布数据异常，可回滚到上一份静态 JSON 产物对应的部署版本。

## 十二、verify 预执行模型发布检查
本提案会修改 CLI 运行时行为、配置 schema、公开规范和 Skill 文档，因此需要执行 CLI/npm 发布与官网 / 文档站同步。

发布前检查：
- `cd cli && npm test` 覆盖 `verify.pre_run_command` 兼容路径。
- `cd cli && npm test` 覆盖 `verify.regression_command` + `verify.incremental_command` 两阶段执行与结果合并。
- `openlogos verify --format json` 输出 `pre_run` 状态、诊断和建议字段。
- `openlogos init`、`openlogos adopt`、`openlogos sync` 对可识别测试栈补齐 verify 预跑配置，无法推断时输出 TODO。
- `logos/spec/logos.config.schema.json` 与官网配置说明同步。

部署后检查：
- 安装发布后的 CLI，构造一个缺少预跑配置且 JSONL 覆盖不足的项目，`openlogos verify` 应输出局部测试诊断。
- 构造两阶段测试 fixture，`openlogos verify --format json` 应展示 regression / incremental 命令状态，并按最后一次同 ID 结果计算。
- 官网 / 文档站能展示新的 verify 配置字段、两阶段结果合并语义和 code-implementor 强制检查规则。

回滚策略：
- npm 包通过发布补丁版本回滚，必要时撤回客户端推荐版本。
- 官网通过 Cloudflare Pages 回滚到上一成功部署。
- 若两阶段模型存在兼容问题，旧项目仍可保留 `verify.pre_run_command` 单阶段路径作为临时降级方案。

## 十三、Reference 子目录发布检查
本提案会修改 CLI `init` / `adopt` 运行时生成的标准目录结构，因此需要执行 CLI/npm 发布，并在部署后检查初始化产物。

发布前检查：
- `cd cli && npm test` 覆盖 `openlogos init` 生成 `logos/resources/reference/requirement`、`todolist`、`code`、`image`、`temp`、`note`。
- `cd cli && npm test` 覆盖 `openlogos adopt` 复用同一套 Reference 子目录结构。

部署后检查：
- 安装发布后的 CLI，执行 `openlogos init smoke --locale zh --ai-tool all` 后，确认 `logos/resources/reference/` 下存在 `requirement/`、`todolist/`、`code/`、`image/`、`temp/`、`note/`。
- 在已有项目接入 fixture 中执行 `openlogos adopt --locale zh --ai-tool cursor` 后，确认 Reference 子目录存在。

回滚策略：
- 若初始化目录结构变更影响发布版本，按既有 npm 补丁版本回滚策略修复；旧项目已生成的 Reference 子目录无需迁移。

## 十四、deploy-done 发布检查

本提案新增 CLI 运行时命令和随包分发的 Skill / Spec，因此需要执行 CLI/npm 发布，并在部署后验证 `openlogos deploy-done` 可用。

发布前检查：
- `cd cli && npm test` 覆盖 `openlogos deploy-done` 的成功与失败分支。
- `cd cli && npm run build` 通过，且命令入口已注册到 CLI help。
- `openlogos deploy-done --format json` 输出稳定 JSON envelope。
- `deployment-executor` skill 已改为部署成功后调用 `openlogos deploy-done`，不再要求 AI 手写 `DEPLOY_DONE`。

部署后检查：
- 安装发布后的 CLI，构造已 `VERIFY_PASS`、需要部署且存在 `[deploy]` section 的提案。
- 写入 `logos/resources/verify/deployment-report.md` 后执行 `openlogos deploy-done --env staging`。
- 确认 `[deploy]` section 全部勾选，`DEPLOY_DONE` 写入，旧 `SMOKE_PASS` / `SMOKE_FAIL` 被清理。
- 执行 `openlogos status --format json`，确认提案进入 `ready-to-smoke` 或 `deploy-done`。

回滚策略：
- 若 `deploy-done` 命令导致状态机兼容问题，按既有 npm 补丁版本回滚策略修复。
- 已写入的 `DEPLOY_DONE` marker 是提案局部状态；回滚 CLI 不应删除用户提案文件。

## 十五、Mermaid Skill 文档发布检查

本提案 `mermaid-syntax-safety` 修改随包分发的 Mermaid 相关 Skill 文档，并同步官网中英文 Skill 文档，因此需要执行官网文档构建与 staging 部署检查。若本次变更随 CLI 版本发布，仍沿用 `cli_tag_release` 的 tag 驱动发布约束；若仅部署官网文档，则只执行 `website_release_sync` 的文档站构建与部署链路。

发布前检查：
- `logos/skills/architecture-designer/SKILL.md` 已包含 Mermaid flowchart/graph 节点标签安全规则，覆盖 `ID["标签文本"]`、`subgraph "名称"`、`<br/>` 多行标签和避免误触发形状语法。
- `logos/skills/scenario-architect/SKILL.md` 已包含 Mermaid sequenceDiagram 安全规则，保留单行约束，并要求复杂路径、JSON、错误码和长说明下沉到步骤说明。
- `logos/skills/deployment-designer/SKILL.md` 已包含部署拓扑图的 Mermaid flowchart/graph 语法安全规则。
- `website/src/content/docs/skills/` 与 `website/src/content/docs/zh/skills/` 下三个对应 Skill 页面已同步展示 Mermaid 语法安全规则。
- `cd website && npm run build` 通过。

部署后检查：
- 官网英文 Skill 页面可访问，并展示 architecture / scenario / deployment 三类 Mermaid 语法安全规则。
- 官网中文 Skill 页面可访问，并展示 architecture / scenario / deployment 三类 Mermaid 语法安全规则。
- architecture / deployment 页面的 flowchart 示例使用 `ID["标签文本"]` 形式，不出现 `PROXY[/voice/api 代理]` 这类会误触发形状语法的普通文本节点。
- scenario 页面的 sequenceDiagram 规则仍要求箭头消息单行，并提示复杂内容放到步骤说明。

回滚策略：
- 官网内容异常时，通过 Cloudflare Pages 回滚到上一成功部署。
- 若随 CLI 包发布后发现 Skill 规则有误，通过补丁版本修正；已生成在用户项目中的历史规格文档不做自动迁移。


## 十六、根目录 AI 指令文件合并发布检查

本提案会修改 CLI `init` / `sync` / `adopt` / `launch` 对根目录 `AGENTS.md` / `CLAUDE.md` 的运行时写入行为，因此需要执行 CLI/npm 发布，并在部署后验证用户自定义配置不会被覆盖。

发布前检查：
- 合并 `deltas/spec/agents-md.md` 后，确认 `spec/agents-md.md` 与 `logos/spec/agents-md.md` 已同步，避免根规格和 dogfooding 副本漂移。
- `cd cli && npm test` 覆盖 `openlogos init` 在已有 `AGENTS.md` / `CLAUDE.md` 时保留用户自定义内容并追加 OpenLogos managed block。
- `cd cli && npm test` 覆盖 `openlogos init --ai-tool <tool>` 在已初始化项目中刷新托管片段但不覆盖用户内容。
- `cd cli && npm test` 覆盖 `openlogos sync` 只替换 `OPENLOGOS:BEGIN` / `OPENLOGOS:END` 内内容，保留 block 外配置。
- `cd cli && npm test` 覆盖 `openlogos adopt` 在存量项目已有 `AGENTS.md` / `CLAUDE.md` 时保留原配置。
- `cd cli && npm test` 覆盖 `openlogos launch` 刷新 launched 指令时保留用户配置。
- `cd cli && npm test` 覆盖大小写变体（如 `agents.md` / `claude.md`）识别，避免误覆盖或重复创建入口。

部署后检查：
- 安装发布后的 CLI，在临时目录预置 `AGENTS.md` 与 `CLAUDE.md` 用户自定义内容后执行 `openlogos init --locale zh --ai-tool all smoke`，确认自定义内容仍存在且 OpenLogos 托管片段已写入。
- 在同一项目中执行 `openlogos sync`，确认自定义内容仍存在，OpenLogos 托管片段被刷新且未重复追加。
- 在存量项目 fixture 中预置 `agents.md` / `claude.md` 小写文件后执行 `openlogos adopt --locale zh --ai-tool cursor`，确认 CLI 复用既有真实路径并保留用户内容。

回滚策略：
- 若根指令文件合并逻辑影响初始化或同步，可按既有 npm 补丁版本回滚策略修复。
- 已在用户项目中追加的 managed block 是普通 Markdown 内容；回滚 CLI 不应删除用户根指令文件。必要时用户可手动移除 `OPENLOGOS:BEGIN` / `OPENLOGOS:END` 托管片段。

## 十七、smoke runner 覆盖发布检查

本提案会修改 smoke 覆盖规则、CLI 预检行为、随包分发的 Skill / Spec 和官网文档，因此需要执行 CLI/npm 发布与官网文档同步。

发布前检查：
- `cd cli && npm test` 覆盖新增 smoke 用例时 runner 缺失、reporter 缺失、用例 uncovered 的诊断。
- `cd cli && npm test` 覆盖 `openlogos smoke --format json` 对 `smoke_runner_missing`、`smoke_reporter_missing`、`smoke_cases_uncovered` 的结构化输出。
- `skills/change-writer/SKILL.md`、`skills/test-writer/SKILL.md`、`skills/code-implementor/SKILL.md` 已要求新增或修改 smoke 用例时同步交付 smoke runner/reporter/dispatcher。
- `logos.config.json.smoke.command` 的推荐配置指向统一 dispatcher，或文档明确项目 runner 如何接入现有 command。

部署后检查：
- 安装发布后的 CLI，构造一个新增 `SMOKE-*` 用例但没有 runner 的提案，执行 smoke 覆盖预检应返回 `smoke_runner_missing`。
- 构造一个 runner 存在但未写入 `smoke-results.jsonl` 的提案，预检或 `openlogos smoke --format json` 应返回 `smoke_reporter_missing`。
- 构造一个结果文件缺少新增 `SMOKE-*` ID 的提案，预检或 `openlogos smoke --format json` 应返回 `smoke_cases_uncovered` 并列出缺失 ID。
- 构造统一 dispatcher 可发现 `scripts/smoke-*.sh` 或等效 runner 的项目，执行 `openlogos smoke --format json` 后新增 smoke ID 不应进入 `uncovered_cases`。

回滚策略：
- 若 smoke 覆盖预检误阻断正常提案，按既有 npm 补丁版本策略修复；必要时临时回退到上一版本 CLI。
- 官网文档异常时，通过 Cloudflare Pages 回滚到上一成功部署。
- 用户项目中已存在的 smoke runner 与 `smoke-results.jsonl` 属普通项目文件，回滚 CLI 不应删除。

## 十八、verify 结果账本一致性发布检查

本提案 `verify-result-consistency-gate` 修改 CLI 运行时代码、测试结果规范与 S13 验收门禁，因此需要执行 CLI/npm 发布，并在部署后验证自动化消费方不能再被不自洽的 verify 结果误导。

发布前检查：
- `cd cli && npm test` 覆盖非法 `status`、未定义结果 ID、统计守恒失败和合法 last-write-wins 的回归用例。
- `cd cli && npm run build` 通过。
- `openlogos verify --format json` 在不自洽账本 fixture 下返回非零退出码，`gate.result="FAIL"`，`gate.reason` 非空。
- 正常全绿且统计自洽的 fixture 仍返回 `gate.result="PASS"`。

部署后检查：
- 安装发布后的 CLI，构造只定义 1 个用例、JSONL 含 1 个 pass 用例和 1 个非法 `status` 结果的项目，执行 `openlogos verify --format json`，应返回 FAIL。
- 构造 defined 用例全部 pass、JSONL 另含未定义 `UT-*` ID 的项目，执行 `openlogos verify --format json`，应返回 FAIL 并列出未定义 ID。
- 构造合法重复 ID 的项目，确认最后一次结果生效且统计自洽时仍可 PASS。
- 使用 RunLogos / driver 消费该 FAIL 响应时，不得继续触发 archive / deploy / release。

回滚策略：
- 若一致性硬门误阻断合法项目，按既有 npm 补丁版本策略修复并发布新 patch。
- 旧项目的 `test-results.jsonl` 是运行时产物，不做迁移；用户可通过清空旧结果文件并重新运行完整测试恢复。
- 官网文档异常时，通过 Cloudflare Pages 回滚到上一成功部署。

## 十九、Codex / Claude Skill 命名空间边界发布检查

本提案 `codex-claude-skill-namespace-separation` 会修改 CLI `init` / `sync` / `launch` 的 AI 工具资产生成行为、Codex 插件模板、Claude Code 插件边界说明、随包分发的规范文档和官网文档，因此需要执行 CLI/npm 发布与官网文档同步。

### 发布前检查
- `cd cli && npm test` 覆盖 Codex repo marketplace 生成、`openlogos` 插件条目刷新和项目插件条目保留。
- `cd cli && npm test` 覆盖历史 `.codex-plugin/` 与 `.agents/skills/*` 兼容路径，确认未知项目 skill 不会被复制到 OpenLogos 插件命名空间。
- `cd cli && npm test` 覆盖 Claude Code `.claude/skills/*` 项目技能保留，确认项目 skill 不进入 OpenLogos 官方 Claude 插件。
- `cd cli && npm test` 覆盖 `AGENTS.md` / `CLAUDE.md` 生成内容中 OpenLogos 方法论技能与项目专属技能分组展示。
- `cd cli && npm run build` 通过，且 npm pack 产物包含更新后的 `plugin-codex/`、`plugin/`、`spec/agents-md.md`、`spec/codex-plugin.md` 与同步后的官网文档源码。
- 官网中英文文档已说明 Codex `openlogos:<skill>`、Claude Code `/openlogos:*` 与项目专属 skill 的边界。

### 部署后检查
- 安装发布后的 CLI，在临时项目执行 `openlogos init smoke --locale zh --ai-tool codex`，确认 `.agents/plugins/marketplace.json` 存在 `openlogos` 条目，OpenLogos 官方技能位于 `openlogos` 插件命名空间。
- 在包含 `.agents/plugins/adcn/skills/release-guard/SKILL.md` 的项目中执行 `openlogos sync`，确认 `adcn` 插件条目和 skill 内容不变，且不存在 `openlogos:release-guard`。
- 在包含历史 `.agents/skills/release-guard/SKILL.md` 的项目中执行 `openlogos sync`，确认该 skill 原样保留，OpenLogos 插件不吸收该 skill。
- 在包含 `.claude/skills/release-guard/SKILL.md` 的项目中执行 `openlogos init --ai-tool claude-code` 和 `openlogos sync`，确认项目 skill 原样保留，`CLAUDE.md` 单独说明项目专属技能。
- 访问官网相关文档页，确认 Codex / Claude Code Skill 命名空间边界说明可见。

### 回滚策略
- 若 Codex marketplace 生成影响已有项目，可通过 npm 补丁版本回滚或修复；历史 `.codex-plugin/` 兼容路径保留，作为临时降级入口。
- 若 Claude Code 项目 skill 边界说明或同步逻辑误阻断用户项目，可按既有 npm 补丁版本策略修复；用户项目中的 `.claude/skills/*` 文件不做自动迁移或删除。
- 若官网文档异常，通过 Cloudflare Pages 回滚到上一成功部署。

## 二十、契约自描述发布检查（contract-self-description）

本提案 `contract-self-description` 修改 CLI 运行时代码（status/next JSON 契约、`loop_state` 挂出判据、verify 同 ID 去重）并新增随包分发的 `spec/schema/` JSON Schema，据「十、提案级发布决策」判定规则第 2 条声明 `deployment_required: true` 并保留 `[deploy]` section。影响环境：本地（全局 npm 安装）；公开 npm 发布沿既有 tag → npm publish + GitHub Release 链路，须经人类确认另行执行。无数据迁移。

### 大版本发布口径

- 本提案的契约破坏性变更——`data` 顶层新增 `contract`（全部 9 个 golden 基线快照重拍）、`next_node` 新增 `dispatch` / `requires_reviewed`（破 R8 八字段锚）、`loop_state` 挂出判据收紧（破「launched 常驻输出」）——**集中在一次大版本（major）发布**交付，破坏面一次说清，不拆散成多个小版本零敲碎打。
- **C2（loop_state 挂出时机收紧）可独立先行以小版本发布救火**：此时 `contract` 字段尚不存在（0.x 前契约时代），「既有字段挂出判据变更即 contract major」的规则自 contract 1.0.0 发布起才起算；且现役 runlogos driver 对「loop_state 缺席」本就走普通推进（runlogos S48 EX-48.9），对消费方向后兼容。先行发布 C2 可立即消灭 loop 劫持整类假死，不必等大版本。
- 交付顺序与提案概述一致（供 slice-planner 参考，非其约束）：C2 最小独立先行（可选救火）→ C1+C3+C5（破坏性集中的大版本核心）→ C4+C6+C7 随同一大版本收尾。

### 契约版本演进策略（D1）

- 大版本发布交付的契约形态即 `contract.version = "1.0.0"`（语义化契约版本，独立于 CLI 版本演进）；此前无 `contract` 字段的历史输出视为「0.x 前契约时代」，消费方按缺字段保守分支处理。
- SemVer 规则：**major** = 必填字段删除/改义、闭合枚举语义变化（含移除值）、既有字段挂出判据变更；**minor** = 向后兼容扩展（新增可选字段、闭合枚举新增值）；**patch** = 不改形态与语义的澄清。
- 版本-schema 一一映射：`spec/schema/status.schema.json`、`spec/schema/next.schema.json` 内嵌契约版本号；响应 `contract.version` 必须与打包 schema 版本一致，CI 校验（见下发布前检查）。

### spec/schema/ 随包打包与包内容验证

- `spec/schema/status.schema.json`、`spec/schema/next.schema.json` 随 npm `prepack` 打入发布包，发布包内 schema 与响应契约同版本演进。

发布前检查：
- `cd cli && npm test` 通过，覆盖：注册表/step_meta/schema 三方同步与 schema 校验（含 dispatch 必填、overlay-add 保守默认后过校验）、漂移注入 `x-future-step` 生产者一致性测试（含 pre-implement 步骤不输出 `loop_state` 反面锚）、响应 `contract.version` 与打包 schema 版本一一对应校验、verify timestamp 去重混合用例。
- `cd cli && npm run build` 通过。
- `cd cli && npm pack` 后验证包内容包含 `spec/schema/*.schema.json`，且 schema 内嵌契约版本 == 响应 `contract.version`（包内容验证测试）。

部署后检查（smoke）：
- 安装发布后的 CLI，在 launched fixture 中执行 `openlogos status --format json` / `openlogos next --format json`，确认 `data.contract.version` 在场、`active_change` 携带 `step_meta` / `facts`、`next_node` 携带完整 `dispatch`。
- 确认 spec 阶段（未消费 slice-exit）的活跃提案确不输出 `loop_state`。
- 详见 `logos/resources/test/smoke/core-smoke-test-cases.md`。

### 回滚预案

- **回装上一版本即可**：npm 全局回装旧版（公开发布则 `dist-tag` 回退 + 回退对应 tag），无数据迁移、无状态文件需要清理。
- 契约新增字段（`contract` / `step_meta` / `facts` / `dispatch` / `requires_reviewed`）对旧消费方为向后兼容扩展：旧 driver 忽略未知字段即可，不因新字段出现而失效。
- `loop_state` 缺席语义旧 driver 本就处理（runlogos S48 EX-48.9，缺席即走普通推进）：新版收紧挂出不会使旧 driver 进入不可用状态；回滚后 `loop_state` 恢复旧挂出行为，同样不破坏消费方。
- 结构化 `SLICES_APPROVED` marker 对旧版 CLI 无碍（旧版仅做存在性判断），回滚不需迁移；`activated_at` 字段随回滚消失，属可接受降级。

## 二十一、change-lint 发布检查（change-lint-shift-left）

### 发布前检查（本地链路）

1. 版本号：`cli/package.json` `version` patch +1（当前 `0.13.14` → `0.13.15`，以部署时实际当前版本为准；`major.minor` 不动）。
2. 构建打包：`cd cli && npm run build && npm pack`；构建产物含 `change-lint` 命令入口（`dist/` 内可 grep 到命令注册）。
3. 回滚来源留存：打包前保留上一版 tarball（`openlogos-cli-<prev>.tgz`）于本地，作为回滚安装源。

### 部署（本机全局）

- `npm install -g <生成的 tarball>`；
- 版本一致性校验：`openlogos --version` 输出与 `cli/package.json` 一致；不一致 → 部署失败，按回滚策略处理。

### 部署后检查

- 冒烟经 `openlogos smoke` 门禁运行 SMOKE-core-51…53（见 `test/smoke/` 补充节）：命令可见性、`--help` 可发现、text/JSON 调用契约（exit 0/2/1）、只读性。
- 冒烟任一失败 → 不得 archive，按失败处理。

### 失败处理与回滚

- 安装失败 / 版本不一致 / 冒烟失败：`npm install -g <上一版 tarball>` 回滚；lint 为纯增量只读命令，回滚零数据副作用、零迁移。
- 回滚后复核 `openlogos --version` 恢复为上一版。

## 二十二、baseline-on-touch 发布检查（S39）

### 发布目标

把 on-touch 提案模板、根/分发 Skills、闭包共享判据、change-lint L9、adopt/next/status 引导与 CREATE merge 支撑作为同一 CLI 版本交付。仅更新仓库源码而未验证打包内容不算部署完成。

### 发布前检查

1. 运行项目规定的全量测试与构建，确认 S09/S20/S33/S35/S39 UT/ST 和 reporter 覆盖全部真实 ID。
2. 生成 npm tarball，检查包内至少包含：
   - 新版 CLI build 产物与 L9 code 注册表；
   - `spec/baseline-closure.md` 及更新后的根 specs；
   - change-writer、brownfield-adopter、scenario/API/DB/test/orchestrator/merge Skills；
   - 初始化/同步模板中的对应 dogfood 副本。
3. 在隔离 staging/本机从 tarball 真实安装，确认 `openlogos --version` 与 `cli/package.json` 一致。
4. 对真实安装包运行 `openlogos smoke` 所承载的 SMOKE-core-54…58；源码目录直调不能替代。
5. 核对 CLI/package、插件 manifest、CHANGELOG、tag 版本一致；标准发布入口仍为 tag 驱动 GitHub Actions，禁止本地手工 npm publish。

### 部署与发布链路

```text
全量测试/构建
  → npm pack
  → staging/本机真实安装
  → smoke 54…58
  → 准备版本/CHANGELOG/tag
  → push tag
  → GitHub Actions publish npm + GitHub Release + website release sync
  → npm view / release / website 交叉核对
```

### 数据与兼容

- 无数据迁移：不批量改写 `baseline_seed_state`、`skip_phases`、provenance、coverage、现有资源或活跃提案。
- 旧项目由新版读取语义立即受益；legacy proposal 无 on-touch-v1 时只走 L1–L8。
- seed JSON shape 保留；消费者无需同步迁移即可继续读取。
- 已经通过普通 delta 合并的用户规格不依赖新运行时闭包状态，回滚 CLI 不删除这些文档。

### 部署后检查

- adopt 后默认主动作是直接 change；required/安全 partial/seeded 均不阻断。另做未终结 journal 故障注入：恢复失败必须返回 `baseline_commit_in_progress` 且读取哨兵证明未访问半新 resources/index。
- 新 change 模板能生成闭包声明与 target mode，change-lint 可见 L9。
- 重复目标/模式冲突返回稳定诊断；合法 CREATE 能在 merge-executor apply 后形成完整文件。
- 包内 Skills 明确无 baseline task、JIT advisory、verified 写回与 baseline warning。
- npm、GitHub Release 与官网展示同一版本。

### 回滚方案

1. 保留上一版 npm tarball、版本号与 dist-tag 指向；发布失败时安装上一版恢复 CLI。
2. tag 发布失败不复用失败 tag，修复后递增 patch 重发。
3. 若新版默认引导或 L9 存在严重回归，回退 CLI/Skills 资产；不回滚用户已经合法合并的规格。
4. 回滚不得改写/删除 seed/provenance、当前 change delta 或 `logos/resources/**`。
5. 记录回滚原因、受影响版本和 smoke 结果到部署报告。

### 发布门结论

本能力需要部署且需要 smoke；verify PASS 后方可执行 `[deploy]`，部署完成后由既有 `openlogos smoke` 独立门判定。此处不新增 baseline 专用部署门。

## 二十三、决策澄清协议 v0.13.25 本地全局部署检查

### 部署目标与边界

- 目标版本：OpenLogos CLI 与插件元数据 `0.13.25`。
- 目标环境：当前开发机的 npm 全局环境。
- 交付方式：从已完成实现且 verify PASS 的工作树构建 CLI，生成本地 npm tarball，再以 tarball 全局安装。
- 数据迁移：无；本次只扩展 proposal 模板、CLI JSON 契约、Skill 和测试能力。
- 明确排除：不创建/推送 `v0.13.25` Git 标签，不执行 npm publish，不创建 GitHub Release，不部署官网，不因本地安装自然推导任何公开发布授权。

### 部署前条件

1. 规格已经合并，代码与测试切片全部完成，OpenLogos reporter 已记录本提案 UT/ST 结果。
2. `openlogos verify` 已由相应授权方执行并得到 PASS。
3. `cli/package.json`、`plugin/.claude-plugin/plugin.json` 和 `CHANGELOG.md` 均声明 0.13.25，构建产物与包内容不含旧版本漂移。
4. 已确认本地部署决定：目标环境、tarball 全局安装方式、0.13.24 回滚来源和 smoke 成功证据均有 `source: user` 记录。
5. 安装前记录当前 `openlogos` 命令解析路径、全局包版本与 Node/npm 环境；准备可重新安装的 0.13.24 tarball 或等价、可验证的回滚来源。

### 构建与打包步骤

在仓库根目录按项目现行脚本完成依赖检查、TypeScript 构建、测试和 npm 包内容检查，然后在 `cli/` 包目录生成 tarball。tarball 文件名和摘要必须写入部署报告，不以工作区源码版本代替安装包版本。

建议核对项：

- 包内包含 CLI 可执行入口、`spec/schema/status.schema.json`、`spec/schema/next.schema.json` 和所需 Skills。
- 包内不包含提案临时文件、guard、测试结果或凭据。
- `npm pack --dry-run`/等价检查显示版本为 0.13.25。
- 实际 tarball 的 `package.json.version` 为 0.13.25。

### 本机全局安装

1. 仅在 verify PASS 且部署执行获得授权后，使用刚生成的 0.13.25 tarball执行 npm 全局安装。
2. 安装后重新解析 `openlogos` 命令路径，避免 shell 缓存或另一个 prefix 下的旧二进制造成假成功。
3. `openlogos --version` 必须返回精确值 `0.13.25`；运行时读取到的 schema 与 Skill 必须来自本次安装包。
4. 部署报告记录：环境、安装前版本、tarball 路径/摘要、安装后版本、命令路径、执行时间、回滚包和结果。
5. 完成部署执行后按既有 `deploy-done` 受控流程记录部署完成；不得手写部署完成 marker。

### 部署后 smoke

部署完成后由独立 `openlogos smoke` 人类确认点执行 `SMOKE-core-59`～`SMOKE-core-61`：

- `SMOKE-core-59`：全局命令路径与版本/包元数据均为 0.13.25。
- `SMOKE-core-60`：已安装 CLI 的 status/next JSON 暴露 clarification 状态、`required_categories` 和完整 `next_decision`。
- `SMOKE-core-61`：需要部署但缺用户 deployment 决定的 proposal 被 fail-closed，且 `next --auto` 不越过 `write-proposal`。

smoke 未执行或未 PASS 时不得归档本提案。

### 失败处理与回滚

以下任一情况立即停止继续推进并恢复 0.13.24：构建/打包失败、全局安装失败、命令解析到错误路径、版本不是 0.13.25、运行时 schema/Skill 缺失、任一 smoke 失败。

回滚步骤：

1. 使用部署前准备的 0.13.24 tarball或等价来源重新执行 npm 全局安装。
2. 重新解析命令路径并确认 `openlogos --version` 返回 0.13.24。
3. 记录失败阶段、错误输出、已恢复版本和遗留诊断材料；不得用公开 npm 发布、tag 或远端 push 作为本地回滚手段。
4. 修复后重新从 verify 开始，重新获得所需执行授权并重走部署/smoke。

### 授权边界

proposal 内的 deployment 决定确认“采用什么部署方案”；实际安装仍属于部署执行授权。人工模式下 verify、部署、smoke 分别确认；全自动模式只按既有 run-scoped standing authorization 推进。无论哪种模式，公开发布都必须由独立 `release` 决定和相应执行权限覆盖。

## 二十四、切片感知 verify v0.13.26 本地全局部署检查

### 部署目标与边界

- 目标版本：当前 `0.13.25` 的下一 patch `0.13.26`。
- 目标环境：当前开发机 npm 全局环境。
- 交付物：本地构建的 tarball、制品 SHA-256、实际安装版本与 smoke 报告。
- 明确不授权：npm publish、Git tag、GitHub Release、官网发布、远端部署或 git push。

### 部署前条件

1. `openlogos verify` 已 final PASS，且本提案的 `[code]` 全部完成。
2. 人类明确授权执行部署。
3. 保存当前全局 `0.13.25` 的命令路径、npm prefix、版本输出和可重新安装 tarball；记录其 SHA-256。
4. 新包的 package/plugin 版本均为 `0.13.26`，包含更新后的 spec、Skill 与 JSON Schema。
5. `npm pack --dry-run` 或等价包内容检查确认不含工作区临时状态和凭证。

### 构建与本机安装

```bash
cd cli
npm test
npm run build
npm pack
shasum -a 256 miniidealab-openlogos-0.13.26.tgz
npm install -g ./miniidealab-openlogos-0.13.26.tgz
```

部署执行必须记录实际 tarball 文件名、哈希、全局 prefix、命令解析路径和安装时间。不得在本阶段执行 `npm publish`。

### 部署后成功证据

1. 新 shell 的 `openlogos --version` 精确为 `0.13.26`，命令路径位于预期 npm 全局 prefix。
2. 全局包中存在 `skills/slice-planner/SKILL.md`、`spec/test-slice-manifest.md` 与对应 JSON Schema。
3. 隔离临时项目验证五切片依次 checkpoint PASS，前四片不生成 `VERIFY_PASS`，最后 checkpoint 后 final 全量 PASS。
4. 验证缺 manifest 输出 `test-slice-manifest-missing` 与 `plan-slices`，恢复后可续跑且 `LOOP_ITERS` 未增加。
5. 验证 checkpoint 真实失败在进程重启后仍归属相同 `attempted_slice_id`。
6. 所有 smoke 结果由统一 reporter 写入，独立 `openlogos smoke` 门禁通过后才允许归档。

### 数据与迁移

无业务数据迁移。新 manifest/checkpoint 文件只位于活跃提案目录；旧多切片活跃提案由 `plan-slices` 恢复，不批量改写。未知 manifest 主版本保持原文件并阻塞。

### 回滚方案

任一版本、包内容、checkpoint/final、恢复或 reporter 检查失败时：

```bash
npm install -g ./miniidealab-openlogos-0.13.25.tgz
openlogos --version
```

回滚成功标准是新 shell 中版本精确返回 `0.13.25`、命令路径恢复到原 prefix，且原 tarball 哈希匹配部署前记录。保留 `0.13.26` 失败制品、日志和临时 fixture 用于诊断；不得以重发同版本掩盖失败。

### 门禁结论

本节只定义部署步骤，不构成执行授权。verify 通过后仍须人类明确授权部署；部署完成后须另行授权 `openlogos smoke`。

## 场景 CREATE 完整性修复 v0.13.27 本地全局部署检查

### 部署目标与边界

- 目标版本：当前 `0.13.26` 的下一 patch `0.13.27`。
- 目标环境：当前开发机的 npm 全局 OpenLogos 环境。
- 交付物：本地构建的 npm tarball、SHA-256、安装前后命令路径/版本证据、SMOKE-core-67～69 结果。
- 部署方式：在 verify PASS 且用户另行授权部署执行后，从 `cli/` 构建并 `npm pack`，以生成的 tarball 执行 `npm install -g`。
- 数据迁移：无；不批量改写项目规格、活跃提案或用户业务数据。
- 明确排除：不执行 npm publish、Git tag、GitHub Release、官网发布、远端部署或 git push；C01 的本机安装决定不构成这些动作的授权。

### 部署前条件

1. 本提案 Delta 已获独立 merge 授权并完成合并，代码切片、UT-S39-28～32、ST-S39-14～16 和相关回归全部实现且由 reporter 记录。
2. `openlogos verify` 已在相应人类确认点执行并 PASS；缺失、失败或 loop-exhausted 时不得部署。
3. `cli/package.json`、插件 manifest 与需要随包分发的元数据均声明精确 `0.13.27`，构建产物无旧版本漂移。
4. 记录当前全局 `openlogos` 的解析路径、npm prefix、精确版本 `0.13.26` 与 Node/npm 环境。
5. 保留可重新安装的 `miniidealab-openlogos-0.13.26.tgz` 或等价可信 tarball，记录其绝对路径和 SHA-256，并准备可复制回滚命令。
6. `npm pack --dry-run` 或等价检查证明新包包含更新后的 CLI build、`spec/baseline-closure.md`、`spec/change-management.md`、change-writer/scenario-architect Skills，不包含 guard、活跃 change、测试结果或凭据。

### 构建、制品校验与本机安装

在仓库根进入 `cli/` 后执行项目现行脚本；具体包管理命令以合并后 `package.json` 为准，最低步骤为：

```bash
cd cli
npm test
npm run build
npm pack --dry-run
npm pack
shasum -a 256 miniidealab-openlogos-0.13.27.tgz
npm install -g ./miniidealab-openlogos-0.13.27.tgz
```

安装操作必须在独立部署授权后执行。安装完成后开启新 shell 或刷新命令哈希，重新解析 `openlogos`，避免旧 prefix/缓存命令造成假成功。部署报告记录 tarball 绝对路径、哈希、安装时间、npm prefix、命令路径、安装前后版本和回滚制品。

### 部署后成功证据

1. 新 shell 的 `openlogos --version` 精确返回 `0.13.27`，命令路径位于部署前确认的 npm 全局 prefix。
2. 全局包的 CLI/package/plugin 版本一致，且包含更新后的 baseline closure/change management 规格与两个 Skill。
3. 隔离临时项目中，完整 `步骤说明`、`主流程`、`主路径步骤`、`主路径`、`正常流程`、`main path` 场景 CREATE 均通过 change-lint。
4. 同一安装包拒绝仅在散文/围栏/注释中出现“步骤”的夹具，拒绝不足 3 步、伪 Mermaid、空异常/追溯夹具。
5. 真正缺少步骤章节时，change-lint exit 2、merge 非零，项目根快照证明无写入副作用。
6. SMOKE-core-67～69 全部由统一 smoke dispatcher 执行并写 `logos/resources/verify/smoke-results.jsonl`；只有独立 `openlogos smoke` 门 PASS 后才能归档。

### 环境隔离与安全

- 所有正反例在 `mktemp -d` 或等价安全临时目录创建，不复用真实活跃提案，不修改本仓 guard/resources。
- 测试输出不得包含凭据、用户文档全文或不必要的绝对路径；失败 fixture 可保留其临时路径供诊断。
- change-lint 的只读快照覆盖文件集合和逐文件 SHA-256；merge 负例额外覆盖 guard、counter、resource index 与 lifecycle markers。

### 失败处理与回滚

构建、包内容、安装、路径/版本、结构化 lint、merge 原子性、runner/reporter 或 smoke 任一失败时立即停止后续归档，保留新 tarball、哈希、日志与隔离 fixture，并执行：

```bash
npm install -g /absolute/path/to/miniidealab-openlogos-0.13.26.tgz
hash -r
openlogos --version
```

回滚成功标准：新 shell 中版本精确为 `0.13.26`，命令解析路径恢复到原 npm prefix，回滚 tarball 哈希与部署前记录一致。回滚只恢复本机全局 CLI，不删除已经合法合并的规格，不触发公开发布。修复部署问题后必须重新从 verify/部署授权点开始。

### 门禁结论

本节只设计部署与 smoke，不执行命令。人工模式下 merge、verify、部署执行、smoke、archive、git push 仍分别需要明确授权；本轮只已获得 plan approval 和 C01 方案选择，尚未获得这些后续动作授权。

## ZCode Adapter staging 真实 tarball 部署检查

### 部署目标与边界

- 目标环境仅为 **staging**：安装本提案构建的真实 npm tarball，并由真实 ZCode CLI/客户端验证随包插件与 Hook 协议。
- 本次不是公开发布：禁止 `npm publish`、Git tag、GitHub Release、官网发布、Cloudflare 部署和 `git push`。
- 部署执行仍在 verify PASS 后，并需要独立的人类部署授权；本节只定义可执行方案，不构成当前执行授权。

### 前置门禁

1. 本提案所有实现切片与 OpenLogos reporter 已完成，验收报告为 PASS。
2. staging 主机安装受支持的 Node.js/npm 与真实 ZCode CLI，能启动全新 ZCode session。
3. 记录当前 staging CLI 版本、来源、上一可用 tarball 路径和 SHA-256；确认回滚 tarball 可离线安装。
4. 使用一次性临时项目与隔离的 ZCode 用户/插件目录，不复用生产凭据或生产工作区。
5. 确认网络、凭据和 npm registry 均非验证必需；tarball 来自当前受控构建目录。

### 制品构建与证明

在未来获部署授权后，部署执行者按仓库真实脚本解析等价命令，不在本 Delta 阶段执行：

1. 安装锁文件依赖，执行 CLI build 与全部自动化测试。
2. 在 `cli/` 运行真实 `npm pack`，保存生成的 `.tgz`，不得以源码链接或 workspace 直连替代。
3. 记录 tarball 文件名、package name、version、字节数和 SHA-256。
4. 展开或列出 tarball，证明包含编译后 CLI、ZCode plugin manifest、Skills、Commands、Agents、`hooks/hooks.json`、共享 Node.js runtime、双语模板与所需规范。
5. 从隔离目录用 tarball 安装 CLI，记录 `openlogos --version` 和实际解析的可执行文件路径，证明未命中全局旧版本。

### staging 安装与真实 ZCode 验证

1. 创建两套一次性 fixture：全新项目用于 init，含既有 AGENTS/`.zcode/config.json`/用户插件的存量项目用于 adopt。
2. 以 tarball 安装的 CLI 分别选择 `zcode` 和 `all`，检查配置、插件 identity、资产布局与用户文件哈希。
3. 按真实 ZCode 的插件安装/启用方式指向 tarball 生成的 OpenLogos 插件，不直接引用仓库 `plugin` 源目录。
4. 启动**新 ZCode session**，确认插件、Skills、Commands、Agents 可发现，SessionStart 注入当前 lifecycle/guard 上下文。
5. 在活跃提案允许范围内发起一项写入并确认执行；再对源码或阶段外路径发起写入，确认 PreToolUse 返回 deny、原因和 exit 2，目标哈希不变。
6. 执行 sync 与 adopted launch，重开 session，证明 launched 资产刷新且重复执行幂等。
7. 对 Claude Code、OpenCode、Codex、Cursor 跑既有最小资产回归，证明 Registry 加法未破坏原宿主。

### 证据清单

- 构建/测试退出状态与 OpenLogos JSONL 结果摘要。
- tarball 路径、版本、大小、SHA-256 及完整文件清单。
- staging 安装命令、实际 CLI 路径、ZCode 版本和隔离目录说明。
- 插件发现、Skills/Commands/Agents、SessionStart 与 PreToolUse allow/deny 的脱敏原始输出。
- 用户资产前后哈希、两次 sync/launch 差异与既有四宿主回归结果。
- 回滚演练结果和恢复后版本/插件状态。

### 失败与回滚

- 任一 build、测试、pack、安装、插件发现、Hook hard guard 或回归检查失败即停止，不进入公开发布。
- 禁用/卸载本次 staging OpenLogos ZCode 插件，移除隔离 fixture 和本次 tarball 安装。
- 从预先记录的上一 tarball 恢复 CLI，恢复上一插件版本或禁用插件；重新启动 ZCode session。
- 校验恢复后的 CLI 版本、插件发现与既有项目用户资产哈希；保留失败日志和本次 tarball，不伪造部署成功标记。
- 回滚只作用于 staging 隔离目标，不删除用户工作区、全局 ZCode 配置或未知 owner 插件。

### 完成判据

只有 SMOKE-core-100～SMOKE-core-107 全部产生可追溯 PASS、制品和回滚证据齐全，且没有 npm/GitHub/官网/git push 外部副作用，才可将本提案 staging 部署判为完成。

## Qoder Adapter staging 真实 tarball 部署方案

### 部署目标与授权边界

- 目标仅为隔离 staging：安装本提案构建的真实 npm tarball，并由真实 Qoder CLI 验证插件与 Hook。
- 禁止 npm publish、Git tag、GitHub Release、官网/Cloudflare 部署和 `git push`。
- 部署必须在 verify PASS 后获得独立人类授权；本节不构成当前执行授权。

### 前置条件

1. 所有实现切片、UT/ST 与 OpenLogos reporter 完成，最终 verify 为 PASS。
2. staging 具备受支持的 Node.js/npm 与真实 Qoder CLI；记录 CLI 绝对路径、版本和可启动新 session 的证明。
3. 保存当前 staging OpenLogos CLI/插件状态、上一可用 tarball 与 SHA-256，确保可离线回滚。
4. 使用一次性 init/adopt fixture 和隔离 Qoder 用户/插件数据目录，不读取生产凭据或生产工作区。
5. 真实 Qoder CLI 缺失、版本不可识别或插件功能不可用时停止；不得用 mock/合同测试替代。

### 制品构建与证明

未来获部署授权后执行仓库真实 build/test/pack 流程：

1. 依据锁文件安装依赖并运行 CLI build、全部自动化测试与 reporter 完整性检查。
2. 在 `cli/` 生成真实 `.tgz`；禁止 workspace link、源码直跑或已发布包替代。
3. 记录 package、version、tarball 字节数和 SHA-256。
4. 列出 tarball，证明包含编译 CLI、`.qoder-plugin/plugin.json`、Skills、Commands、Agents、`hooks/hooks.json`、runtime 与必要规范。
5. 从隔离目录安装 tarball，记录 `openlogos --version` 和实际可执行文件路径，排除全局旧版本。

### staging 安装与真实 Qoder CLI 验证

1. 创建空项目和包含既有 AGENTS、Qoder settings、用户插件/未知文件的存量项目。
2. 分别执行 qoder 与 all 的 init/adopt，核对配置、plugin identity、资产清单与用户文件前后哈希。
3. 按 Qoder CLI 官方插件安装/启用流程加载安装产物；不得引用仓库模板源码。
4. 启动新 Qoder CLI session，验证唯一插件 identity、Skills、Commands、Agents 与 SessionStart 上下文。
5. delta-writing 下用真实 Qoder 发起允许写入；再请求源码、提案外和 symlink 逃逸写入，验证 permissionDecision、reason、exit 2 与目标哈希。
6. 连续 sync、两次 adopted launch，每次刷新后重开 session；第二次托管资产应 unchanged，用户资产不变。
7. 对 Claude Code、OpenCode、Codex、Cursor、ZCode 运行既有最小回归。

### 证据清单

- build/test 退出状态、UT/ST JSONL 摘要。
- tarball 路径、版本、大小、SHA-256 与完整文件清单。
- staging 安装命令、实际 OpenLogos/Qoder CLI 路径、Qoder 版本、隔离目录说明。
- 插件发现、Skills/Commands/Agents、SessionStart、PreToolUse allow/deny 的脱敏原始 stdout/stderr/exit code。
- 用户资产前后哈希、两次 sync/launch 差异、五个既有宿主回归和回滚结果。

### 失败与回滚

- 任一 build、test、pack、安装、真实插件发现、hard guard 或回归失败即停止，不产生部署成功结论。
- 禁用/卸载本次隔离 Qoder 插件与 tarball CLI，恢复上一 tarball/插件状态并启动新 session。
- 校验恢复后的 CLI 版本、插件状态和用户资产哈希；保留脱敏失败日志与失败制品。
- 回滚只作用于 staging 隔离目标，不删除真实用户工作区、全局 Qoder settings 或未知 owner 插件。

### 完成判据

只有 SMOKE-core-108～SMOKE-core-115 全部产生可追溯 PASS、制品与回滚证据齐全，且无公开发布、部署或 push 外部副作用，才能判定本提案 staging 部署完成。

## WorkBuddy Adapter v0.13.28 隔离 staging 部署方案

### 部署目标与授权边界

- 仅在隔离 staging 安装本提案构建的 `0.13.28` 真实 npm tarball，并由真实 WorkBuddy 5.3.5+ 验证插件、组件和 Hook。
- 禁止 npm publish、Git tag、GitHub Release、官网/Cloudflare 部署和 `git push`。
- 本节只定义未来步骤；必须在代码实现、verify PASS 和用户另行授权部署后执行。

### 前置条件

1. 所有代码切片、UT/ST 和 reporter 完成，最终 `openlogos verify` 为 PASS。
2. staging 具备受支持的 Node.js/npm 和真实 WorkBuddy 5.3.5+；记录绝对路径、版本及新 session 启动证据。
3. 保存部署前 OpenLogos CLI、插件状态、上一可用 `0.13.27` tarball 和 SHA-256，确保可离线回滚。
4. 使用一次性 init/adopt workspace 与隔离 WorkBuddy profile/plugin 根，不读取生产凭据或真实用户工作区。
5. 对 settings、用户插件、项目资产和原生记忆建立脱敏的前后不透明证据；不得读取记忆正文。

### 制品构建与证明

未来获授权后按仓库真实脚本执行 build/test/pack：

1. 依据锁文件安装依赖，执行构建、全部测试及 reporter 完整性检查。
2. 在 `cli/` 运行真实 `npm pack`；禁止 workspace link、源码直跑或公开 registry 包替代。
3. 记录 package name、精确版本 `0.13.28`、tarball 路径、字节数和 SHA-256。
4. 列出 tarball，证明包含编译 CLI、`.workbuddy-plugin/plugin.json`、Skills、Commands、Agents、`hooks/hooks.json`、runtime 和相关规范。
5. 从隔离目录安装 tarball，记录 `openlogos --version` 与解析路径，排除全局旧版本。

### 真实 capability probe 与安装

1. 执行真实 WorkBuddy 版本探测，要求 `>=5.3.5`；无法识别或版本过低即停止。
2. 按官方插件安装/启用流程加载 tarball 产物生成的插件，不引用仓库模板源码。
3. 由真实宿主证明唯一插件 identity 可发现，Skills/Commands/Agents 可列出，扩展 SessionStart/PreToolUse Hook capability 可用。
4. 插件或 Hook capability 缺失时不得仅凭文件存在继续，也不得用 mock/直接调用 runtime 冒充。
5. 刷新后始终启动新 WorkBuddy session；旧 session 不作为成功或失败的唯一依据。

### staging 验证顺序

1. 空项目执行 `init --ai-tool workbuddy`，存量 fixture 执行 `adopt --ai-tool workbuddy`，另验证 `all` 稳定展开。
2. 核对配置、plugin identity、资产清单与用户边界前后证据。
3. 在真实新 session 验证插件、Skills、Commands、Agents 和 SessionStart 磁盘上下文。
4. 在 delta-writing 中执行一项允许写入，再请求源码、提案外和 symlink 逃逸写入；验证 allow/deny、reason、exit code 与文件哈希。
5. 连续 sync、两次 adopted launch，每次刷新后重开 session，证明第二次托管资产 unchanged。
6. 对 Claude Code、OpenCode、Codex、Cursor、ZCode、Qoder 执行最小回归。

### 证据清单

- build/test/reporter 状态，tarball 路径、版本、大小、SHA-256 和完整清单。
- OpenLogos 与 WorkBuddy 的真实路径、版本、隔离 profile/workspace 标识及 capability probe 原始脱敏输出。
- 插件/组件发现、SessionStart、PreToolUse allow/deny 的 stdout/stderr/exit code 与目标 SHA-256。
- settings、用户插件、项目资产、原生记忆边界前后证据，两次 sync/launch 差异和既有宿主回归。
- 回滚演练及恢复后的 CLI 版本、插件状态和边界哈希。

### 失败与回滚

- 任一 build、test、pack、安装、版本、真实插件发现、Hook hard guard、记忆零写入或回归失败即停止，不产生部署成功结论。
- 禁用/卸载本次隔离 WorkBuddy 插件和 `0.13.28` CLI，重新安装已校验 SHA-256 的 `0.13.27` tarball，启动新 session。
- 校验恢复后的 CLI 版本、插件状态和用户边界证据；保留脱敏失败日志与失败制品。
- 回滚只作用于隔离 staging；不修改真实用户 WorkBuddy settings、工作区、原生记忆或未知插件。

### 完成判据

只有 SMOKE-core-116～SMOKE-core-123 全部产生可追溯 PASS、制品/capability/回滚证据齐全，且没有公开发布或 push 副作用，才能判定 staging 部署完成。

## TRAE 本地负向制品验证部署方案（0.13.29）

### 一、部署目标与门禁

- 部署对象：本仓库构建的真实 `@miniidealab/openlogos@0.13.29` npm tarball，而非 TRAE Adapter 或插件。
- 环境：仅 `local-isolated`；一次性 npm prefix、HOME、cache、workspace 和 evidence root。
- 前置门禁：规格已合并、代码完成、`openlogos verify` 已通过且用户明确授权部署。
- 完成标记：全部部署检查和回滚恢复通过、`[deploy]` 勾满后，才允许受控执行 `openlogos deploy-done --env local-isolated`。
- 后续 smoke：部署完成后须再次获得明确授权，才执行 `openlogos smoke --env local-isolated`。

### 二、隔离部署拓扑

```mermaid
flowchart LR
  W["OpenLogos 仓库<br/>已通过 verify"] --> P["npm pack<br/>0.13.29 候选 tarball"]
  B["固定 0.13.28<br/>回滚 tarball"] --> I["一次性 npm prefix<br/>local-isolated"]
  P --> I
  I --> C["tarball 内 openlogos CLI"]
  C --> Q["一次性 init / sync 项目"]
  Q --> N["TRAE 排除负向检查"]
  N --> E["脱敏报告与 JSONL 证据"]
  X["真实用户 HOME / 全局 npm / TRAE 用户资产"]:::external
  I -. "禁止触达" .-> X
  classDef external fill:#eee,stroke:#777,stroke-dasharray:4 4
```

### 三、输入、环境变量与目录

| 输入/变量 | 必需 | 合同 |
|---|---:|---|
| `OPENLOGOS_TRAE_LOCAL_TARBALL` | 是 | 本次真实 tarball；包名正确、版本精确 `0.13.29`、SHA-256 可追溯 |
| `OPENLOGOS_TRAE_ROLLBACK_TARBALL` | 是 | 已校验真实 tarball；版本精确 `0.13.28`、SHA-256 可追溯且可离线安装 |
| `OPENLOGOS_TRAE_LOCAL_ROOT` | 由执行器创建 | `mktemp -d` 产生的一次性根，禁止指向仓库根、`$HOME`、`~` 或 `/` |
| `HOME` | 隔离覆盖 | `$OPENLOGOS_TRAE_LOCAL_ROOT/home`，不得继承真实用户 HOME |
| npm prefix/cache | 隔离覆盖 | 分别位于 `$OPENLOGOS_TRAE_LOCAL_ROOT/prefix` 与 `cache` |
| workspace/evidence | 隔离创建 | 位于一次性根的 `workspace` 与 `evidence`；报告不得含凭据或记忆正文 |

执行器必须先解析所有目录 realpath，并证明可写目标均位于一次性根下；不得通过 symlink、PATH 或 npm 配置逃逸。无需任何网络密钥、TRAE 凭据或发布凭据。

### 四、构建、打包与身份核验

1. 在仓库 `cli/` 执行既有测试与 build，再执行 `npm pack` 生成候选 tarball；任一步失败即停止。
2. 校验源码版本元数据：`cli/package.json`、`cli/package-lock.json` 与随包插件 manifest 均为 `0.13.29`。
3. 对打包产物执行只读清单检查，记录包名、version、文件列表、字节数和 SHA-256；清单必须含 CLI 运行入口及负向 smoke runner/reporter 所需文件。
4. 独立校验回滚 tarball 的包名、版本 `0.13.28`、清单和 SHA-256；禁止从公共 registry 临时解析或用目录/link 替代。
5. 将两个输入 tarball 的绝对路径、大小、SHA-256 写入脱敏部署证据，不修改 tarball 字节。

### 五、`0.13.29` 隔离安装与检查

1. 创建一次性根及 home/prefix/cache/workspace/evidence 子目录，设置最小 PATH 使 tarball 内 CLI 优先。
2. 以本地 tarball 安装到隔离 prefix；禁止全局安装、workspace link 和源码直跑。
3. 解析 `openlogos` 可执行文件 realpath，断言位于隔离 prefix；执行版本检查，必须精确输出 `0.13.29`。
4. 在隔离 workspace 运行最小 init/sync 负向检查：显式 `trae` 首写前失败，`all` 只含既有七宿主，配置含 `trae` 的 sync 在总事务前失败。
5. 对合成 `.trae/**`、settings、账号占位、`enabled_folders` 和不透明记忆 fixture 比较前后清单/大小/SHA-256；不读取记忆正文。
6. 记录命令、退出码、脱敏 stderr、入口、版本、七宿主结果、写入审计和哈希证据。

### 六、回滚与恢复演练

1. 保存候选安装态证据后，在同一隔离 prefix 卸载/替换候选包并从固定输入安装 `0.13.28`。
2. 重新解析 CLI realpath，确认仍位于同一 prefix 且版本精确为 `0.13.28`；执行既有七宿主最小状态检查，TRAE fixture 哈希必须不变。
3. 再从原候选 tarball 恢复 `0.13.29`，核验入口、版本、tarball SHA 关联和最小 TRAE 排除检查。
4. 任一卸载、安装、入口、版本、用户边界或恢复检查失败时部署 FAIL；不得用“命令可执行”或“重新安装理论可行”替代实际演练。
5. 回滚只作用于一次性 prefix，不修改真实全局 CLI、真实项目、TRAE 应用或用户状态。

### 七、清理、失败保留与公开副作用

- 成功后可删除一次性根；清理目标必须先核验为本次显式创建的具体路径，禁止宽泛递归目标。
- 失败默认保留一次性根中的脱敏证据以供诊断；仅由显式保留策略决定，绝不保存凭据、账号内容或真实记忆正文。
- deployment report 必须声明：npm publish/dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署和 `git push` 均未执行。
- 本方案无数据库、数据迁移、生产流量、域名、证书或远程服务变更。

### 八、部署完成检查清单

- [ ] 候选 tarball 包名、版本 `0.13.29`、清单、大小和 SHA-256 可追溯。
- [ ] 回滚 tarball 包名、版本 `0.13.28`、清单、大小和 SHA-256 可追溯。
- [ ] HOME、prefix、cache、workspace、evidence realpath 全部位于一次性根。
- [ ] 实际 CLI 入口来自隔离 prefix；不存在 workspace link、源码入口或全局回退。
- [ ] 显式 TRAE 首写前失败，`all`/sync 只含既有七宿主，TRAE fixture 哈希不变。
- [ ] `0.13.29 → 0.13.28 → 0.13.29` 已实际完成，恢复后最小排除检查通过。
- [ ] `deployment-report.md` 已记录脱敏证据、失败模型、清理策略和公开副作用为零。

### 九、Smoke 输入与门禁结论

部署后的独立 smoke 必须覆盖：SMOKE-core-124 真实制品身份、SMOKE-core-125 隔离边界、SMOKE-core-126 显式 TRAE 首写前拒绝、SMOKE-core-127 `all`/sync 七宿主排除、SMOKE-core-128 软控制不得判定 PASS 与用户资产零触达、SMOKE-core-129 真实回滚恢复。

六个 ID 任一缺失、skip 或失败即整体 FAIL。全部通过只证明 OpenLogos `0.13.29` 候选 tarball 在本地安装态保持 TRAE non-deployable，并且可在隔离环境回滚；不授权公开发布，也不改变 D06 hard guard BLOCKED。

## 测试变更语义修复 v0.13.30 本机全局部署方案

### 一、部署目标与授权边界

- 部署对象：本仓库完成 build/test 后由 `npm pack` 生成的真实 `@miniidealab/openlogos@0.13.30` tarball。
- 目标环境：本机当前 npm 全局 prefix；验证项目必须是一次性 fixture，不得对本仓库活跃提案执行 merge 事故夹具。
- 前置门禁：规格已合并、代码和 reporter 已完成、`openlogos verify` PASS，且用户另行明确授权部署。
- 本节只定义部署方案，不构成当前部署、smoke 或公开发布授权。
- 禁止 `npm publish`、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署、`git push`，也禁止以公开 registry 包或 workspace link 代替本次制品。

### 二、部署前快照与回滚输入

1. 解析并记录当前 `openlogos` 命令 realpath、shell command resolution、npm global prefix、全局包名/版本和插件版本；刷新 shell hash 后重复确认。
2. 固定可离线恢复的真实 `0.13.29` tarball，记录绝对路径、包名、版本、字节数、文件清单与 SHA-256；不得把临时网络下载作为唯一回滚来源。
3. 对当前全局安装包清单及关键入口计算 SHA-256，记录安装前状态；不得读取或记录 npm token、registry 凭据或其它秘密。
4. 创建仅用于验证的一次性 fixture/evidence 根，核验 realpath 不等于仓库根、真实用户项目、`$HOME`、`~` 或 `/`；失败证据须脱敏。
5. 任一版本、路径、权限或回滚制品不可证时停止，不卸载或覆盖当前全局包。

### 三、候选制品构建与身份核验

1. 按锁文件执行仓库既有依赖、build、全部 UT/ST 和 OpenLogos reporter 完整性检查；任何失败都阻止 pack/install。
2. 在 `cli/` 运行真实 `npm pack`，记录 tarball 绝对路径、包名、精确版本 `0.13.30`、大小和 SHA-256。
3. 校验 `cli/package.json`、`cli/package-lock.json` 根包版本、Claude/Codex/ZCode/Qoder/WorkBuddy 有版本字段的 plugin manifest 与 tarball 元数据均为 `0.13.30`；无版本字段的目录不得新增伪字段。
4. 列出 tarball 内容，确认包含编译后 CLI、各既有插件资产、`spec/test-slice-manifest.md`、`spec/baseline-closure.md`、运行时和 smoke dispatcher/runner/reporter；禁止源码直跑或目录/link 安装。
5. 对候选 tarball 做一次只读解包核验；解包内容、package metadata 与记录 SHA-256 不一致即失败。

### 四、本机全局安装与入口证明

1. 保存部署前快照后，从已固定候选 tarball 安装到已记录的 npm global prefix；安装命令必须显式引用本地 tarball。
2. 刷新 shell command cache，在新 shell 中解析 `openlogos` realpath，必须位于该全局 prefix 的候选包入口；不得命中仓库源码、workspace link、临时 prefix 或旧缓存。
3. 执行 `openlogos --version` 并读取全局 package/plugin metadata，全部应精确为 `0.13.30`；比较 tarball 清单中的关键文件 hash。
4. 在一次性 fixture 项目仅执行无破坏性的 status/version/协议资产读取，证明安装态 CLI 可启动且 TestChangeSetReader 资产随包；本阶段不运行事故 merge 或写本仓库 marker。
5. 记录安装命令、exit code、prefix、realpath、版本、关键文件 SHA-256 与 fixture 路径；所有证据必须可关联候选 tarball hash。

### 五、实际回滚与恢复演练

1. 候选入口证明通过后，从固定本地 `0.13.29` tarball 替换全局安装；刷新新 shell，确认 realpath 仍在同一 prefix、版本精确为 `0.13.29`，并执行上一版最小只读入口检查。
2. 再从原始候选 tarball 恢复 `0.13.30`，重复 realpath、版本、package/plugin metadata、关键文件 hash 与最小启动检查。
3. 两次切换都必须引用已记录 SHA-256 的本地 tarball；不得在回滚中从 registry 解析 latest 或重新打包一个“等价”版本。
4. 任一步失败立即尝试恢复部署前快照所指版本和入口；若恢复也失败，明确报告全局环境处于未恢复状态并停止，不产生部署完成标记。
5. 回滚/恢复不删除未知全局包、真实用户项目、配置或凭据；仅替换本次明确识别的 OpenLogos 全局包。

### 六、失败处理与证据

- build/test/pack/版本/清单/SHA、全局安装、入口、回滚或恢复任一失败即部署 FAIL，保留脱敏命令、stderr、exit code 与具体制品。
- `deployment-report.md` 必须记录部署前快照、候选/回滚 tarball、安装与两次切换、最终全局状态、失败处置和公开副作用审计。
- 报告必须逐项声明未执行 npm publish/dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署与 `git push`。
- 部署通过后只说明 `0.13.30` 已安装并可回滚；仍须用户独立授权后，才可执行 SMOKE-core-130～SMOKE-core-134。

### 七、完成判据

- 候选与回滚 tarball 的包名、版本、清单、大小和 SHA-256 均固定且可离线读取。
- 本机全局实际入口来自 `0.13.30` tarball，版本和所有既有 plugin 版本元数据一致。
- `0.13.30 → 0.13.29 → 0.13.30` 已真实完成，每一步入口、版本与 tarball identity 可证。
- 最终全局状态为 `0.13.30`，临时 fixture 未触达本仓库活跃提案或真实用户项目。
- deployment report 完整，公开发布与 push 副作用为零，并停在独立 smoke 授权点。

### 一、部署目标与授权边界

构建真实 `@miniidealab/openlogos@0.13.31` npm tarball，证明 CLI、proposal/tasks 模板、双语 change-writer、生成插件、JSON Schema 与 asset manifest 属于同一合同；verify 通过且用户另行授权后，部署到本机 npm 全局环境并保留 0.13.30 可恢复制品。

本方案不授权 smoke、npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。RunLogos companion 不在本部署中安装或修改。

### 二、部署拓扑

```mermaid
flowchart LR
    Repo["OpenLogos workspace<br/>verified source"]
    Pack["npm pack<br/>0.13.31 tarball"]
    Iso["Isolated HOME / npm prefix / Codex cache"]
    Global["Local global npm prefix"]
    Rollback["Pinned 0.13.30 tarball"]
    Evidence["Deployment evidence root"]

    Repo --> Pack
    Pack --> Iso
    Iso --> Evidence
    Pack --> Global
    Rollback --> Global
    Global --> Evidence
```

### 三、前置条件与输入

- `openlogos verify` 已 PASS，全部目标测试由 OpenLogos reporter 形成可追溯结果。
- 工作区改动已由规格/代码提交边界隔离，不用脏工作树临时文件替代随包资产。
- 固定候选 tarball 绝对路径、大小、SHA-256；固定当前 0.13.30 tarball、SHA-256、全局 prefix、命令 realpath 与版本。
- 一次性 HOME、npm prefix、Codex cache、fixture workspace 和 evidence root 均由安全临时目录创建并逐一 realpath 校验。
- 不要求 registry、发布 token、Cloudflare/GitHub Secret 或 RunLogos 仓库写权限。

### 四、制品构建与身份核验

1. 在 `cli/` 执行全量测试与 build，再执行 `npm pack --json` 生成本地 tarball。
2. 校验 tarball 包名、version、bin 入口、文件清单、大小和 SHA-256。
3. 校验 CLI/package 与所有有版本字段的插件 manifest 精确为 0.13.31。
4. 解包检查 `openlogos/asset-manifest@1`：package version、Plan contract version、proposal/tasks 模板、`SKILL.md`、`SKILL.en.md` 与生成插件 hash 完整。
5. 重新计算每个资产 hash；任一缺失、重复、同 semver 不同字节或 plugin build diff 均在安装前失败。

### 五、隔离安装态验证

1. 将候选包安装到一次性 npm prefix，清除 shell command cache，并从新 shell 解析 `openlogos` realpath/version。
2. 在一次性中文与英文 launched fixture 分别执行 init/change，核对 canonical proposal summary 与空 `[code]` 锚点。
3. 写入合法/缺 summary/旧 code checkbox 三种 plan，分别运行 change-lint/status/next/flow fixture，验证四方一致和精确 issues。
4. 在一次性 Codex cache 安装候选插件，核对版本 + asset hash；同版本旧字节必须被识别而非复用。
5. 运行 sync 两次，验证 stamp 的 `planContractVersion/managedAssetsHash`、幂等、用户/项目自有 Skill 与未知资产字节不变；每次刷新后用新 session 读取。

### 六、本机全局部署与入口证明

仅在隔离验证全绿且用户明确授权部署后：

1. 安装固定 0.13.31 tarball 到已记录的本机全局 prefix。
2. 新 shell 核验命令 realpath、prefix、CLI/package/plugin versions 与 asset manifest hash。
3. 不在本仓活跃提案运行破坏性 merge fixture；只读 status/next 可运行，写路径使用一次性项目。
4. 生成 `logos/resources/verify/deployment-report.md`，记录命令、exit code、版本、realpath、tarball SHA、资产对账与公开副作用审计。

### 七、回滚与恢复

1. 在相同 prefix 实际安装固定 0.13.30 tarball，打开新 shell 核验版本与入口。
2. 用固定 0.13.31 tarball恢复，重新核验版本、入口与最小合法 Plan Package fixture。
3. 任一步失败立即恢复部署前快照；不得从网络临时下载未固定制品作为唯一回滚来源。
4. 恢复失败保留脱敏 evidence，提案保持未完成，不写 DEPLOY_DONE 或 SMOKE_PASS。

### 八、数据、密钥与清理策略

- 无数据库或业务数据迁移；sync stamp 是向后兼容新增字段。
- 不读取账号、token、真实 Codex 对话缓存或项目自有 Skill 内容；资产比较只保存路径、大小和 hash。
- 仅清理本次创建且 realpath 位于一次性根内的 fixture；真实全局 prefix 只通过 npm 安装/回滚管理，不递归删除。

### 九、部署后检查与 smoke 输入

- 全局制品与 asset manifest 身份：SMOKE-core-135。
- 中英文 scaffold 与 L0 精确 issues：SMOKE-core-136。
- change-lint/status/next/flow 四方一致与零写：SMOKE-core-137。
- sync stamp、用户资产、幂等与新 session：SMOKE-core-138。
- plugin/Codex cache 同版本漂移识别：SMOKE-core-139。
- `0.13.31 → 0.13.30 → 0.13.31` 回滚恢复与公开副作用为零：SMOKE-core-140。

### 十、门禁结论

部署需要：是；数据迁移：否；回滚：必须；部署后 smoke：必须且独立授权。任一制品、资产、四方一致性、隔离或回滚证据缺失均不得执行 `openlogos deploy-done`。

## OpenLogos 0.14.0 merge transaction 本机全局 candidate 部署

### 部署目标与授权边界

本部署只把当前仓库构建出的 `@miniidealab/openlogos` `0.14.0` npm tarball 安装到本机全局环境，供安装态 smoke 和后续 RunLogos 真实跨仓 E2E 使用。它必须在 `openlogos verify` PASS 且用户明确授权部署后执行。

该授权不包含 `npm publish`、Git tag、GitHub Release、官网部署或 `git push`；部署脚本和 runner 的调用图不得包含这些命令。

### 部署前冻结

在改变全局安装前记录：

```bash
command -v openlogos
openlogos --version
npm prefix -g
npm root -g
npm list -g @miniidealab/openlogos --depth=0
```

部署报告必须保存旧命令绝对路径、精确版本 `0.13.31`、npm 全局 prefix/root、安装来源和可复制回滚命令。若无法证明旧版本恢复来源，不得覆盖全局安装。

### 构建与制品校验

在 `cli/` 内执行项目锁定的测试/build/prepack流程，再生成 tarball：

```bash
npm test
npm run build
npm pack
shasum -a 256 miniidealab-openlogos-0.14.0.tgz
```

`cli/package.json`、lockfile、插件/随包版本事实必须精确为 `0.14.0`。解包检查必须证明 tarball 含：

- `openlogos/merge-transaction@1` schema；
- next/status 更新后的 schema；
- 中文和英文 merge-executor Skill；
- contract hash/golden 所需资产；
- `merge-transaction status|seal|apply` 命令实现。

只生成 tarball而不安装，部署状态仍为未完成。

### 本机全局安装

```bash
npm install -g ./miniidealab-openlogos-0.14.0.tgz
hash -r 2>/dev/null || true
command -v openlogos
openlogos --version
openlogos merge-transaction --help
```

必须在新 shell 或清除命令缓存后验证：

1. `command -v openlogos` 指向预期全局 prefix 下的可执行文件；
2. `openlogos --version` 精确输出 `0.14.0`；
3. `merge-transaction --help` 暴露 status/seal/apply 且不暴露外部 manifest 成功入口；
4. 运行时 schema/contract hash 与 tarball 冻结值一致；
5. 全局二进制不通过仓库源码相对路径或开发 symlink 启动。

完成后按既有 `deploy-done` 合同记录环境、命令路径、版本、tarball 绝对路径/SHA-256、schema/contract hash 与回滚事实；禁止手写不含证据的 `DEPLOY_DONE`。

### 安装态 smoke 与 RunLogos 交接

部署完成后，在独立 smoke 人类门运行 `openlogos smoke`，覆盖 SMOKE-core-141～SMOKE-core-150。smoke PASS 后冻结以下 candidate facts 供 RunLogos companion change 消费：

- 全局 `openlogos` 绝对路径；
- 版本 `0.14.0`；
- tarball SHA-256；
- merge transaction schema hash 与 contract hash；
- OpenLogos smoke report/marker identity。

RunLogos 必须调用该绝对全局命令完成 CREATE、MODIFY、mixed、no-delta、validator retry、crash recovery 和 response-lost E2E。若下游使用源码路径、mock、手工 target/marker 或预造 receipt，验收无效。

### 回滚

出现安装失败、命令路径/版本错误、随包资产缺失、contract hash 漂移或安装态 smoke FAIL 时：

1. 停止向 RunLogos 宣布 candidate ready；
2. 使用部署前冻结的 0.13.31 安装来源执行可复制回滚命令；
3. 清除 shell 命令缓存并重新验证路径与 `openlogos --version`；
4. 记录失败阶段、候选 tarball hash、脱敏诊断、回滚命令和回滚结果；
5. 未恢复到已记录旧事实前，不得归档本提案。

回滚只恢复全局安装，不回退仓库内已提交规格/代码；后者遵循变更流程另行修复。

### 成功标准

- verify PASS；
- 0.14.0 tarball、SHA-256 与随包资产完整；
- 本机全局命令路径和版本正确；
- 安装态 smoke PASS；
- RunLogos 真实跨仓 E2E PASS；
- 无公开发布副作用；
- 回滚事实可复现。

## 0.14.0 消费者合同修正 candidate 部署计划


### 部署目标与前置条件

目标为本机全局 npm prefix，不含公开发布。前置条件：本 follow-up canonical verify PASS、部署任务获得独立授权、旧全局 candidate 已冻结为可回滚 tarball，并记录入口、realpath、版本和 SHA-256。

### 执行步骤

1. 从 follow-up worktree 构建并测试，执行真实 npm pack。
2. 记录新 tarball 绝对路径、大小、SHA-256；明确旧 tarball/schema/contract hash 失效。
3. 在隔离 prefix 安装并执行 version/help、abort、slot descriptor、无环 receipt、status/recover golden 自检。
4. 使用显式 tarball 安装到本机全局；复核 `command -v`、realpath、0.14.0、随包 schema/Skill 与新双 hash。
5. 写部署报告并通过 `openlogos deploy-done` 标记 follow-up 部署完成。
6. 暂停 follow-up 正式 smoke，先把新合同交给 RunLogos 实现真实 E2E。
7. RunLogos 回传后按旧 slug smoke/archive → follow-up smoke/archive → branch 合入 master 的顺序交接。

### 回滚与失败

pack、安装、自检或全局身份任一失败，立即用冻结的旧 candidate tarball 恢复，复核版本/入口/hash 并记录失败。不得使用 registry 不确定版本或源码 link 代替回滚。

### Smoke 策略

SMOKE-core-151+ 覆盖新合同；旧 SMOKE-core-150 仍由原提案运行。两个 slug 的报告和 marker 独立，均 PASS 前不得完成最终集成。

## OpenLogos 0.14.1 本机全局 patch candidate 部署方案

### 部署目标与授权边界

- 部署对象：当前仓库构建的真实 `@miniidealab/openlogos@0.14.1` npm tarball。
- 目标环境：本机 npm 全局 prefix；计划阶段已观测为 `/opt/homebrew`，执行时必须重新读取，不把历史值当作实时事实。
- 当前回滚基线：本机全局 `openlogos` 0.14.0；执行时冻结命令路径、realpath、package root、安装来源和本地回滚 tarball SHA-256。
- 前置门禁：规格已合并、实现切片全部完成、OpenLogos reporter 完整、`openlogos verify` 为 PASS，且用户明确授权本地全局部署。
- 本地部署授权不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push；调用图出现任一此类动作即失败。
- smoke 是部署后的独立确认点；部署完成只允许执行受控 `openlogos deploy-done --env local-global`，不得自动运行 smoke。

### 部署拓扑

```mermaid
flowchart LR
    Repo["OpenLogos仓库<br/>verify已通过"] --> Pack["npm pack<br/>0.14.1 tarball"]
    Old["当前全局0.14.0<br/>固定回滚tarball"] --> Prefix["本机npm全局prefix"]
    Pack --> Prefix
    Prefix --> CLI["新shell全局openlogos"]
    CLI --> Check["版本、插件、asset与candidate自检"]
    Check --> Report["deployment-report.md"]
    Report --> Gate["deploy-done<br/>local-global"]
    Gate --> Smoke["独立授权后的SMOKE-core-157至159"]
    Remote["npm registry、GitHub、Cloudflare、Git远端"]:::external
    Pack -. "禁止发布" .-> Remote
    classDef external fill:#eee,stroke:#777,stroke-dasharray:4 4
```

### 环境、凭据与数据边界

- 需要本机 Node.js 18+、npm、可写的当前 npm 全局 prefix，以及创建隔离临时目录的权限。
- 不需要 `NPM_TOKEN`、GitHub token、Cloudflare token、生产凭据、域名或远程服务账号；发现部署命令要求这些凭据时停止。
- 无业务数据库、schema 或用户数据迁移。npm 全局 package 是唯一运行环境变更；测试 fixture、证据与回滚包放在 realpath 已验证的一次性或提案局部路径。
- 不读取或修改其它用户项目、真实 HOME 下未知配置、未知 owner 插件或 npm prefix 之外的文件。

### 部署前事实冻结

执行者在任何全局安装前完成并记录：

1. `command -v openlogos`、可执行文件 realpath、`openlogos --version`、`npm prefix -g` 与 `npm root -g`。
2. 从全局 package root 读取 package、五类插件 manifest 与 asset manifest，确认当前状态精确为 0.14.0 且不是 workspace link。
3. 从当前已安装 0.14.0 package root 生成本地回滚 tarball，或选择已有固定 tarball；核验包名、版本、bin、文件清单与 SHA-256，并实际在隔离 prefix 试装/执行 `--version`。
4. 形成可复制回滚命令：从该绝对 tarball 路径重新全局安装，启动新 shell，复核入口、realpath、版本和 package/plugin/asset identity。
5. 若无法得到可验证的 0.14.0 回滚制品，停止部署；不得把未固定的 registry 下载当作唯一恢复方案。

### 0.14.1 构建与制品证明

未来获得部署执行授权后，在项目根按以下等价步骤执行；本 Delta 阶段不运行命令：

1. `cd cli && npm test`：全量 UT/ST 与 OpenLogos reporter 必须通过，覆盖 UT-S19-22、UT-S19-23、ST-S19-15。
2. `cd cli && npm run build`：TypeScript 构建通过，`dist/index.js` 存在且 bin 可执行。
3. `cd cli && npm pack --json`：生成真实 0.14.1 `.tgz`；prepack 重新生成 asset manifest 并打入当前 skills、spec 与五类插件模板。
4. 解析 pack JSON 与 tarball，记录绝对路径、package name、version、bin、文件数、压缩/解压大小和 SHA-256。
5. 解包重算 package、Claude/Codex/ZCode/Qoder/WorkBuddy manifest 和 asset manifest：当前 identity 均为 0.14.1，manifest 文件 hash 与 tarball 字节一致。
6. 在隔离 prefix 先执行 ST-S19-15；真实完成 `0.14.1 → 0.14.0 → 0.14.1`，每一步新 shell 入口、版本、package root 和制品 SHA 都一致，失败注入可恢复。

任一 test、build、pack、清单、版本、hash、隔离安装或回滚检查失败即停止，不触碰本机真实全局安装。

### 本机全局安装与自检

1. 只对已冻结 SHA-256 的 0.14.1 tarball 绝对路径执行 `npm install -g <tarball>`；禁止 `npm link`、相对 workspace 安装、仓库 `node dist` 或公开 registry 包替代。
2. 清除当前 shell 命令 hash，启动新 shell，重新读取 `command -v openlogos` 与 realpath；二者必须位于执行时读取的 npm 全局 prefix/bin。
3. 执行 `openlogos --version`，必须精确输出 0.14.1；读取全局 package、五类插件和 asset manifest，版本必须全部为 0.14.1。
4. 从全局 package 重算 merge transaction schema/contract、双语 Skill 和 asset hash，并与部署前冻结的源码/tarball 事实对账。
5. 运行不改用户工作区的最小命令面检查和 candidate evidence validator；0.14.0 旧 facts、混合版本或缺字段必须稳定拒绝。
6. 全部通过后写 `logos/resources/verify/deployment-report.md`，记录时间、环境 `local-global`、命令摘要、制品 SHA、安装前后入口/版本、回滚点、数据迁移“无”、公开副作用“零”和未解决风险。
7. 报告完整且 `[deploy]` 任务全部完成后，执行 `openlogos deploy-done --env local-global`；随后停在独立 smoke 授权点。

### 失败与回滚

- 安装或自检失败：立即从冻结的 0.14.0 tarball 绝对路径重新全局安装，启动新 shell，验证入口、realpath、版本、package/plugin/asset identity 和 rollback SHA。
- 回滚成功：报告失败阶段、0.14.1 candidate SHA 与恢复后的 0.14.0 事实；不执行 `deploy-done`，不运行 smoke。
- 回滚失败：停止一切后续动作，保留脱敏诊断和两个 tarball，不再重试未知安装源；显式报告全局环境可能处于混合状态。
- 仅清理本次创建且 realpath containment 已验证的临时目录；不得递归删除 npm prefix、HOME、仓库或未知目录。
- 不使用手写 marker 代替部署状态，也不在失败后写 `DEPLOY_DONE` / `SMOKE_PASS`。

### 部署后检查与 smoke 输入

部署完成后的独立 smoke 必须覆盖：

- SMOKE-core-157：新 shell 全局入口、0.14.1 package/五类插件/asset manifest、tarball SHA 与文件清单同源。
- SMOKE-core-158：使用该绝对全局入口验证 merge transaction 公共消费者合同、candidate evidence 与 reporter 归属，不读取仓库源码或内部私有文件。
- SMOKE-core-159：真实执行 `0.14.1 → 0.14.0 → 0.14.1` 并逐步核对入口/版本/SHA，扫描调用图确认 npm/GitHub/Cloudflare/Git 远程副作用为零。

三个 ID 必须由统一 dispatcher 发现的真实 runner 执行，并向 `logos/resources/verify/smoke-results.jsonl` 写唯一结果。任一缺失、skip、fail、重复矛盾、环境/candidate/hash 不一致或证据不完整，Smoke Gate 必须 FAIL。

### 完成判据

只有真实 0.14.1 tarball、本机全局安装、自检、部署报告和受控 `DEPLOY_DONE` 均完成，且后续独立授权的 SMOKE-core-157～159 全部真实 PASS、最终全局版本恢复为 0.14.1、公开发布副作用为零，才可认为本地候选交付闭环完成。

## OpenLogos 0.14.2 Preflight/Reopen 本机候选部署方案


### 部署目标与授权边界

目标是构建并验证固定字节的 `@miniidealab/openlogos@0.14.2` npm tarball，在隔离 prefix 证明新/旧事务行为与完整回滚后，再在独立授权下覆盖本机全局0.14.1，并在后续独立授权下执行smoke和RunLogos恢复。

本节是部署计划，不构成执行授权。npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare部署和git push均不在范围内。

### 前置条件

1. 25个Delta已合并，代码切片与全部UT/ST/SMOKE runner/reporter完成，`openlogos verify`为PASS。
2. 用户明确授权本机部署后才开始pack/install；smoke与RunLogos恢复分别再次确认。
3. 工作区待部署字节已形成可追溯提交或固定source hash集合，避免脏工作区混入tarball。
4. 记录当前全局0.14.1命令路径、realpath、npm prefix、package version及随包schema/skill/golden/asset hashes。
5. 冻结可离线安装的0.14.1回滚tarball及SHA-256；无法取得固定回滚制品时不得覆盖全局。

### 0.14.2 构建与制品证明

1. 在仓库真实CLI目录运行完整测试、build和package asset生成流程。
2. 执行真实`npm pack --json`，记录tarball绝对路径、文件名、字节数和SHA-256。
3. 校验package/plugin/asset版本均为0.14.2，且tarball包含编译CLI、merge transaction schemas、status/next schemas、双语merge-executor Skill、golden和smoke runner。
4. 从tarball而非源码/workspace link导入语义validator，验证completed golden及公共字段集合。
5. candidate facts任一不一致立即停止并重新build/pack，不复用旧hash或覆盖同名不同字节。

### 隔离安装与行为矩阵

在一次性npm prefix安装0.14.2，并使用新shell/绝对入口运行：

| 类别 | 必须证明 |
|---|---|
| 新事务 | 歧义after表在seal前退回collecting；无seal、journal、apply staging或正式写入 |
| 新事务成功 | preflight-bound seal与apply重算一致并completed |
| legacy sealed | 无preflight record的0.14.1 fixture通过时沿用legacy seal；可归因失败时只退回错误slot |
| 崩溃窗口 | transaction rename前/后fault分别收敛完整sealed/collecting；残留私有字节不影响status/next |
| fatal边界 | OpenLogos producer、mixed attribution、metadata drift、journal存在均不清slot |
| 回滚 | 0.14.1→0.14.2→0.14.1→0.14.2，入口及全部资产hash与所选版本一致，无混装 |

### 本机全局安装

只有隔离矩阵全部PASS后才安装同一SHA-256 tarball到已冻结全局prefix。新shell必须核验：

- `openlogos --version`、命令路径和realpath；
- package/plugin/asset identity；
- merge/status/next schema与contract hashes；
- 新事务seal正反例、legacy最小reopen、reporter可写临时fixture；
- 全局旧文件不存在、npm缓存或shell hash未指向0.14.1。

### Smoke 与 RunLogos 交接

获得smoke授权后执行SMOKE-core-160～162并写`smoke-results.jsonl`。获得RunLogos恢复授权后：

1. 在RunLogos项目根确认guard、transaction ID `mtx_7e0341e3719feccd22ef7615`、plan/target-set/seal和15个slot。
2. apply触发preflight reopen，确认只`core-S44-test-cases.md` slot缺失、其余14个submitted。
3. 在声明staging修正`UT-S44-24`六列表格，submit同slot；不得写正式baseline或transaction私有文件。
4. 同transaction重新seal/apply至completed，核验receipt、final/artifact hashes、test-change-set和`SPEC_MERGED`。
5. 出现不可归因fatal、drift或recovery错误立即停止，不abort/新建transaction掩盖。

### 失败与回滚

- pack/隔离/回滚任一步失败：不覆盖全局。
- 全局安装或自检失败：立即用固定0.14.1 tarball恢复，并复核入口和全部资产hash。
- smoke失败：不生成SMOKE_PASS；修复后重新verify/pack/install/smoke，或回滚0.14.1。
- RunLogos失败：不伪造completed/receipt/marker，不修改未授权仓库事实。

### 完成判据

部署完成只证明0.14.2固定制品已正确安装且可回滚；smoke与RunLogos transaction completed分别由其独立报告/receipt证明。任何公开发布、archive或push仍需独立授权。

## Authority Closure 本机 candidate 部署方案

### 部署目标与授权边界

以固定 npm tarball 在隔离 prefix 验证 Authority Closure evaluator、根规范、六个 Skill、插件/cache 投影与 asset manifest 同源；verify 通过后仍需用户分别授权部署和 smoke。不执行公开 npm publish、tag、release、官网发布或 git push。

### 部署前冻结

- 当前全局 `openlogos` 版本、入口、realpath、package root、plugin/asset manifest hash。
- 可恢复的当前版本 tarball/安装命令及 SHA-256。
- candidate 版本、tarball 绝对路径、文件清单、大小和 SHA-256。
- 当前工作区与活跃 change 状态；不把未提交源码作为安装态证据。

### 构建与隔离安装

1. 全量测试与 build 通过后 pack candidate，只使用该固定 tarball完成后续步骤。
2. 在 `mktemp -d` 创建隔离 npm prefix，安装 tarball并从新 shell 解析入口。
3. 核对 CLI version、package realpath、根 `spec/authority-closure.md`、六个 Skill 及插件/cache 资产 hash 与 manifest。
4. 运行 required/not_applicable、五类 violation、status/next/flow 同源夹具。
5. 运行 stale/conflict/response-lost/restart/legacy-writer/cutover rollback 行为矩阵。

### writer cutover 与 projection 校验

冻结 authority identity 后先证明旧 writer 被拒绝，再启用新 mutation entry；从 authority 重建投影并以 generation/version/hash/receipt 校验 freshness。未取得 exit evidence 前不得宣称 cutover 完成。不得让两个独立 writer 同时成功。

### 回滚

candidate 产生任何不可逆业务写入前可以恢复冻结版本。失败时移除 candidate 入口、重装固定旧 tarball，验证 version/realpath/assets/最小行为全部回到 before。随后再次安装同一 candidate，证明过程幂等且无混合资产。

### Smoke 与完成条件

SMOKE-core-163～167 全部通过并写入 `logos/resources/verify/smoke-results.jsonl`；candidate identity、asset hashes、共享 evaluator、stale/restart/cutover 和回滚证据齐全。任一失败不得写伪成功 marker，不进入 archive。

## OpenLogos 0.14.4 嵌套章节锚修复本机全局部署方案

### 部署目标与授权边界

把嵌套章节锚同源解析修复冻结为唯一 `@miniidealab/openlogos@0.14.4` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.3`。部署完成后仍需独立 smoke 授权；RunLogos 原 transaction 的 submit/seal/apply 还需该仓库独立 merge 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。规格 merge、verify、部署、smoke、RunLogos merge 与 archive 互不替代授权。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片和 UT-S09-271～274、ST-S09-106～107、UT-S37-37～40、ST-S37-09～10 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.3`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash 与最小 transaction 行为。
3. 冻结可离线恢复的 `0.14.3` tarball、SHA-256 与可复制安装命令；若没有固定回滚制品或回滚自检失败，不得覆盖全局。
4. 冻结 RunLogos transaction `mtx_e7f7b924499d49f96aaf8a2f` 的 plan/target-set identity、7 个 slot descriptor、当前 6 个 submitted hash、唯一 missing slot、phase/classification 与正式目标 before hash。该读取只做证据，不写 RunLogos。
5. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合；不得把无关脏工作区字节打入 candidate。

### 0.14.4 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本。

禁止继续以 `0.14.3` 构建新字节。任一 package/plugin/asset 仍为旧版或出现同版异字节，candidate identity 失败，必须重新生成资产、build 与 pack。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行项目规定的完整 test/build/package-assets 流程。
2. 执行真实 `npm pack --json`，记录 tarball 绝对路径、文件名、字节数、文件清单和 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.4` version、transaction schema/contract、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity，旧 SHA-256 立即作废。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.4` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| raw submit | 合法 Agent final bytes 通过声明 staging path submit；submit 不因标题路径语义拒绝 |
| nested MODIFIED | `父标题 > 叶标题` 在 before/final 唯一解析，seal/apply 完成且正式标题保持真实 level/text，不出现字面量路径标题 |
| fence/ambiguity | 围栏内伪 marker/heading被忽略；0 命中、多命中、错误父链、同锚多 writer 稳定 fail-closed |
| producer parity | change-lint、Agent verifier、OpenLogos composer 对同一 hit identity 一致；旧私有 parser/regex 不可达 |
| local reopen | 错误 Agent slot 在 seal preflight 只退回自身；修正后同 transaction completed，其它 slot hash不变 |
| apply identity | seal 后 source/before/content/parser identity 漂移均在首写前拒绝，零 journal/正式副作用 |
| rollback roundtrip | `0.14.3→0.14.4→0.14.3→0.14.4` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局；保留脱敏 fixture 与稳定错误摘要，修复后重新 verify/build/pack/install 全链路。

### 本机全局部署

只有隔离矩阵与 `0.14.3` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.4` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos`、realpath、package root 与安装来源；
- `openlogos --version` 精确为 `0.14.4`；
- package/plugin/asset/schema/Skill/runner identity 与 tarball 逐项一致；
- 最小嵌套锚 submit/seal/apply 正反例和 reporter 写入临时 fixture；
- 全局旧文件、缓存入口与任一 `0.14.3` 混合资产均不存在。

部署成功只表示固定 candidate 已安装；不生成 `SMOKE_PASS`，不自动执行 RunLogos transaction，不视为公开发布。

### Smoke 与 RunLogos 原事务交接

获得独立 smoke 授权后，使用本机全局绝对入口执行 SMOKE-core-168，并将逐步证据写入 `logos/resources/verify/smoke-results.jsonl`。获得 RunLogos merge 独立授权后：

1. 在 RunLogos 项目根只读核对 guard、slug、transaction ID、plan/target-set、6 个 submitted hash与唯一 missing slot仍等于冻结事实。
2. 生成产品设计目标的完整 final bytes，写入 transaction 声明 staging path并 submit；不得写正式 resources、transaction JSON、receipt 或 marker。
3. 调用 seal，证明共享 resolver 命中 `七、项目文件夹动态 watcher 交互规则 > 7.1 已打开文件外部变化感知`，phase 进入 sealed而非再次局部 reopen。
4. 调用 apply至 completed，核对 receipt、final/artifact hashes、`SPEC_MERGED` 与正式目标，确认其它 6 个 slot hash及 transaction identity 未变。
5. 失败时按 stable classification/target归因修复并重试；不 abort、不创建新 transaction、不伪造 completed/receipt/marker。

### 失败、自愈与回滚

- build/pack/隔离/回滚演练失败：不触碰全局，修复后重新 verify 和制品链。
- 全局安装或身份自检失败：立即使用冻结 `0.14.3` tarball恢复，并核验 entry/version/assets/最小行为；无法证明恢复完整时报告全局环境不一致并停止。
- smoke 失败：不得写 `SMOKE_PASS` 或 archive；修复代码后重新 verify、提升/保持合法 candidate identity、pack、部署与 smoke，或恢复固定 `0.14.3`。
- RunLogos 原事务失败：保留 transaction 权威状态；只在可归因 missing slot 上自愈。source/before/plan drift、apply journal 或 recovery_required 必须停止并按对应仓库授权处理。
- 原 transaction 成功 apply 后 rollback boundary 关闭：不得重新启用旧 parser 或用 `0.14.3` 重写该 transaction，只能前滚修复。

### 完成判据

以下证据必须分别成立：

1. 固定 `0.14.4` tarball identity 与隔离矩阵 PASS；
2. 本机全局 entry/version/package/plugin/asset 全部指向同一 candidate；
3. `0.14.3↔0.14.4` 回滚/恢复可复制且无混装；
4. SMOKE-core-168 由真实安装态 runner 唯一 PASS；
5. RunLogos 原 transaction `mtx_e7f7b924499d49f96aaf8a2f` 在独立授权后 completed，7/7 与 receipt/hash可复算；
6. npm registry、tag、release、官网和 Git 远端均零副作用。

## OpenLogos 0.14.5 sync YAML 与 overlay 版本修复本机全局部署方案

### 部署目标与授权边界

把「资源索引结构化写入 + 降级告警可见 + overlay 内容版本单一权威与存量有条件迁移」冻结为唯一 `@miniidealab/openlogos@0.14.5` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.4`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。规格 merge、verify、部署、smoke 与 archive 互不替代授权。

**本次为何必须走安装态**：缺陷的触发前提是真实 `openlogos init` 模板产出的 `resource_index: []`，而既有回归测试的 fixture 与该模板形态不一致，正是这一点让缺陷长期漏网。源码测试通过不能替代「安装态真实 init → 放文档 → sync → 解析」这条路径的证据。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT-S08-43～46、ST-S08-30～31、UT-S09-275～278、ST-S09-108、UT-S11-75～77、ST-S11-44 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.4`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash 与最小 `init`/`sync`/`flow show` 行为。
3. 冻结可离线恢复的 `0.14.4` tarball、SHA-256 与可复制安装命令；若没有固定回滚制品或回滚自检失败，不得覆盖全局。
4. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合；不得把无关脏工作区字节打入 candidate。

### 0.14.5 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本。

禁止继续以 `0.14.4` 构建新字节。任一 package/plugin/asset 仍为旧版或出现同版异字节，candidate identity 失败，必须重新生成资产、build 与 pack。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行项目规定的完整 test/build/package-assets 流程。
2. 执行真实 `npm pack --json`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.5` version、内置 flow 模板、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity，旧 SHA-256 立即作废。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.5` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| 缺陷复现路径 | 真实 `init` 新项目 → 放入任意可识别文档 → `sync` → `logos-project.yaml` 可被 CLI 捆绑解析器解析，新条目挂在 `resource_index` 下 |
| 三形态补录 | 空 flow sequence、空 block、键缺失三种形态补录后均可解析；既有条目、其它顶层键与注释守恒 |
| 幂等与原子 | 重复 `sync` 不重复追加、无键序/注释漂移；序列化自检失败时目标文件字节不变 |
| 降级可见 | 人为构造 `recovered` / `error` 两态，`status` 与 `next` 人类可读输出均出现告警并点名 `resource_index`；命令执行后目标文件字节不变 |
| golden 零漂移 | 健康项目的 `status` / `next` / `flow show` 输出逐字节不变 |
| overlay 写入端 | GUI 项目 `sync` 写出的 overlay `extends` 等于 loader 映射值，产物无字面量版本号；`flow show --resolved --lifecycle launched` 无版本不匹配告警 |
| overlay 迁移 | 落后且引用全部可解析 → 自动提升并提示、用户自定义 ops 保留；存在失效 node id → 保持原值并继续告警（负向） |
| rollback roundtrip | `0.14.4→0.14.5→0.14.4→0.14.5` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局；保留脱敏 fixture 与稳定错误摘要，修复后重新 verify/build/pack/install 全链路。

### 本机全局部署

只有隔离矩阵与 `0.14.4` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.5` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos`、realpath、package root 与安装来源；
- `openlogos --version` 精确为 `0.14.5`；
- package/plugin/asset/schema/Skill/runner identity 与 tarball 逐项一致；
- 在临时 fixture 上跑通最小复现路径与 overlay 版本正反例，reporter 正常写入；
- 全局旧文件、缓存入口与任一 `0.14.4` 混合资产均不存在。

部署成功只表示固定 candidate 已安装；不生成 `SMOKE_PASS`，不视为公开发布。

### Smoke 与完成条件

获得独立 smoke 授权后，使用本机全局绝对入口执行 SMOKE-core-169，并将逐步证据写入 `logos/resources/verify/smoke-results.jsonl`。smoke 只在一次性临时项目上操作，不得触碰本仓或用户其它项目的 `logos-project.yaml` 与 `logos/flow/*.yaml`。

### 失败、自愈与回滚

- build/pack/隔离/回滚演练失败：不触碰全局，修复后重新 verify 和制品链。
- 全局安装或身份自检失败：立即使用冻结 `0.14.4` tarball 恢复，并核验 entry/version/assets/最小行为；无法证明恢复完整时报告全局环境不一致并停止。
- smoke 失败：不得写 `SMOKE_PASS` 或 archive；修复代码后重新 verify、提升/保持合法 candidate identity、pack、部署与 smoke，或恢复固定 `0.14.4`。
- 任何阶段都不得为让断言通过而改写用户项目的正式文档；降级态样本必须在一次性 fixture 中构造。

### 完成判据

以下证据必须分别成立：

1. 固定 `0.14.5` tarball identity 与隔离矩阵 PASS；
2. 本机全局 entry/version/package/plugin/asset 全部指向同一 candidate；
3. `0.14.4↔0.14.5` 回滚/恢复可复制且无混装；
4. SMOKE-core-169 由真实安装态 runner 唯一 PASS；
5. 健康项目 golden 零漂移可复核；
6. npm registry、tag、release、官网和 Git 远端均零副作用。

## OpenLogos 0.14.6 归档寻址与 smoke 账本修复本机全局部署方案

### 部署目标与授权边界

把「归档事务只读寻址 + 写动作 fail-closed + 环境不具备显式 skip」冻结为唯一 `@miniidealab/openlogos@0.14.6` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.5`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须走安装态**：`SMOKE-core-168` 由 runner 调用**全局** `openlogos` 求值，因此「归档事务可寻址」与「Gate 3.8 恢复可达」这两个事实只能在安装态取证；源码 verify 只能证明判据成立，不能证明门禁真的从恒红回到了可用。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT-S09-279～282、ST-S09-109、UT-S19-29～32、ST-S19-18 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.5`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash 与最小 `merge transaction status` / `smoke` 行为。
3. 冻结可离线恢复的 `0.14.5` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. 冻结一个**已归档**提案的 slug 及其事务 ID / receipt_sha256 作为只读寻址的对照事实；该读取只做证据，不改写任何归档内容。
5. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.6 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.6`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.5`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.5` 构建新字节。任一 package/plugin/asset 仍为旧版或出现同版异字节，candidate identity 失败。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack --json`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.6` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.6` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| 归档只读寻址 | 对已归档提案以其 slug 只读查询事务，返回的 transaction_id 与 receipt_sha256 与归档前冻结事实一致 |
| 活跃路径零回归 | 未归档提案经 guard 与显式 slug 两条既有路径解析，输出与 `0.14.5` 逐字节一致 |
| 写动作 fail-closed | 对归档提案发起 submit-content / seal / apply / recover / abort 全部被拒且给出稳定 classification；事务文件与 receipt 字节不变 |
| 歧义 fail-closed | 同一 slug 命中多个归档目录时报歧义、不取第一个 |
| 不适用显式 skip | 缺宿主 / 缺历史制品 / 缺 env 的 runner 为其全部 owned ID 写 skip + 原因并成功退出；账本无零记录退出 |
| 账本三态 | 真实失败仍判 fail；不存在伪造 pass；skip 在 JSON 与报告的 skipped_cases 中可审计 |
| 一次性用例重放 | 目标事务已 completed 时走幂等重放核对判 pass，不重复提交、不重新 seal/apply、不新建事务 |
| rollback roundtrip | `0.14.5→0.14.6→0.14.5→0.14.6` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。

### 本机全局部署

只有隔离矩阵与 `0.14.5` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.6` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos`、realpath、package root 与安装来源；
- `openlogos --version` 精确为 `0.14.6`；
- package/plugin/asset/schema/Skill/runner identity 与 tarball 逐项一致；
- 在临时 fixture 上跑通归档只读寻址与写动作拒绝的最小正反例；
- 全局旧文件、缓存入口与任一 `0.14.5` 混合资产均不存在。

部署成功只表示固定 candidate 已安装；不生成 `SMOKE_PASS`，不视为公开发布。

### Smoke 与完成条件

获得独立 smoke 授权后，使用本机全局绝对入口执行 `SMOKE-core-170`，并在同一轮账本中复核 `SMOKE-core-168` 由永久失败恢复为可重放通过。

**本次 smoke 的验收目标是门禁本身**：修复前 Gate 3.8 结构上不可达。修复后应观察到——`SMOKE-core-168` 转 pass；环境不具备的用例转为带原因的 skip 并从 uncovered 中消失；Gate 3.8 的结果重新反映真实防线。若 Gate 仍 FAIL，必须逐条给出归因（哪条 fail、哪条仍 uncovered、为何），**不得以放宽判据、伪造记录或改写 guard 收尾**。

### 失败、自愈与回滚

- build/pack/隔离/回滚演练失败：不触碰全局，修复后重新 verify 和制品链。
- 全局安装或身份自检失败：立即使用冻结 `0.14.5` tarball 恢复并核验；无法证明恢复完整时报告全局环境不一致并停止。
- smoke 失败：不得写 `SMOKE_PASS` 或 archive；修复后重新 verify、pack、部署与 smoke，或恢复固定 `0.14.5`。
- 任何阶段都不得为让断言通过而改写已归档提案、guard 或用户正式文档。

### 完成判据

1. 固定 `0.14.6` tarball identity 与隔离矩阵 PASS；
2. 本机全局 entry/version/package/plugin/asset 全部指向同一 candidate；
3. `0.14.5↔0.14.6` 回滚/恢复可复制且无混装；
4. `SMOKE-core-170` 由真实安装态 runner 唯一 PASS，且同轮 `SMOKE-core-168` 恢复通过；
5. 账本中不存在零记录退出的 runner，skip 均带不适用原因；
6. npm registry、tag、release、官网和 Git 远端均零副作用。

## OpenLogos 0.14.7 资源索引扫描与描述规则修复本机全局部署方案

### 部署目标与授权边界

把「候选集合排除事务工作区 + 路径判据从根锚定 + 场景目录兜底规则」冻结为唯一 `@miniidealab/openlogos@0.14.7` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.6`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须走安装态**：三条缺陷的净效果只在真实 `openlogos init` 产出的目录形状 + 真实 `sync` 扫描上完整显现。源码测试可以覆盖每条判据，但「索引产出真的对了」这一事实要靠安装态四步路径取证——前两次发布也都是在安装态才发现真问题。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT-S08-47～50、ST-S08-32～33 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.6`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash 与最小 `init` / `sync` 行为。
3. 冻结可离线恢复的 `0.14.6` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.7 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.7`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.6`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.6` 构建新字节。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack --json`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.7` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.7` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| 四步复现路径 | init → 两份权威文档 → 同名 seed 快照 → sync：索引恰含 2 条权威条目、0 条快照条目 |
| 权威场景文档 | `core-scenario-candidates.md` 被收录，且描述为场景实现语义，不得是「验收报告」 |
| verify 分层 | `verify/` 顶层报告仍正常收录；其子目录（事务工作区/证据包/部署制品）下的文件一律不进候选 |
| 判据锚定 | 对每条规则，权威路径命中、同名嵌套路径不命中；嵌套路径不得获得与权威相同的描述 |
| kind 对齐 | baseline-seed 每个 kind 的规范产出路径均能推断出非空描述 |
| 既有条目守恒 | sync 前后既有 `resource_index` 条目逐字不变，CLI 未删除任何条目 |
| 零回归 | 其余扫描根的收录集合、`SXX-` 文档描述、幂等与守恒与 `0.14.6` 一致 |
| rollback roundtrip | `0.14.6→0.14.7→0.14.6→0.14.7` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。

### 本机全局部署

只有隔离矩阵与 `0.14.6` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.7` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos`、realpath、package root 与安装来源；
- `openlogos --version` 精确为 `0.14.7`；
- package/plugin/asset/schema/Skill/runner identity 与 tarball 逐项一致；
- 在临时 fixture 上跑通四步复现路径的最小正反例；
- 全局旧文件、缓存入口与任一 `0.14.6` 混合资产均不存在。

部署成功只表示固定 candidate 已安装；不生成 `SMOKE_PASS`，不视为公开发布。

### Smoke 与完成条件

获得独立 smoke 授权后，使用本机全局绝对入口执行 `SMOKE-core-171`，并将逐步证据写入 `logos/resources/verify/smoke-results.jsonl`。

smoke 只在一次性临时项目上操作；**不得触碰本仓或用户其它项目的 `logos-project.yaml`**，也不得为构造断言而清理任何既有索引条目。

### 失败、自愈与回滚

- build/pack/隔离/回滚演练失败：不触碰全局，修复后重新 verify 和制品链。
- 全局安装或身份自检失败：立即使用冻结 `0.14.6` tarball 恢复并核验；无法证明恢复完整时报告全局环境不一致并停止。
- smoke 失败：不得写 `SMOKE_PASS` 或 archive；修复后重新 verify、pack、部署与 smoke，或恢复固定 `0.14.6`。
- 任何阶段都不得为让断言通过而删除用户项目的既有索引条目或改写正式文档。

### 完成判据

1. 固定 `0.14.7` tarball identity 与隔离矩阵 PASS；
2. 本机全局 entry/version/package/plugin/asset 全部指向同一 candidate；
3. `0.14.6↔0.14.7` 回滚/恢复可复制且无混装；
4. `SMOKE-core-171` 由真实安装态 runner 唯一 PASS；
5. 四步复现路径的索引产出恰含 2 条权威条目、0 条快照条目；
6. npm registry、tag、release、官网和 Git 远端均零副作用。

## OpenLogos 0.14.8 plan 门死锁修复本机全局部署方案

### 部署目标与授权边界

把「authority closure 分阶段校验 + 复用测试 ID 接入」冻结为唯一 `@miniidealab/openlogos@0.14.8` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.7`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须走安装态**：死锁的观察面是 `openlogos next` 的 `proposal_step` 派生与 `guard-check` 的实际拦截，二者都是安装态行为。源码测试能证明判据分级正确，但「新建 fact 的提案真的能走到 `ready-to-delta` 并被 `plan-exit` 消费」只有在装好的 CLI 上跑一遍才算数。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT-S05-47～48、ST-S05-22、UT-S35-121～124、ST-S35-22 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.7`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash 与最小 `next` / `change-lint` 行为。
3. 冻结可离线恢复的 `0.14.7` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.8 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.8`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.7`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.7` 构建新字节。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack --json`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.8` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.8` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| 死锁解除 | 含 `change: create` 的 required fact 提案、无任何 test delta 时，`next --format json` 的 `proposal_step == "ready-to-delta"` |
| plan 门可消费 | 该提案经正常 gate 路径写入 `PLAN_APPROVED` 与 `GATE_AUTO_PASSED`，无需手工创建 marker |
| plan 非放行 | `tests` 为空或含非法 ID 时，plan 阶段仍判 `authority_closure_incomplete` 并停在 `writing` |
| spec 强度不降 | `tests` 引用不存在的 ID 时，`change-lint` 全量门仍判 `authority_closure_incomplete` |
| merge 强度不降 | 同一情形在 merge preflight 仍 fail-closed |
| 阶段对称 | 同一提案下 `tests` 与 `authority_ref` 在 plan 阶段的判定宽严一致 |
| 复用测试 ID 生效 | 「## 复用测试 ID」小节所列的既有 ID 被 closure 采信 |
| 零回归 | 不含 required fact 的提案、fact 全为 `change: modify` 的提案，其 `proposal_step` 与 L10 结果与 `0.14.7` 一致 |
| 判据单点回归 | 从解包 tarball 的 dist 入口核验：`HISTORICAL_MARKERS` 只有一处定义；`next.schema.json` 的 `proposalStep` 枚举与 `REGISTERED_STEPS` 键集逐项相等——**打包产物本身**而非仅 workspace 满足单点与锚 |
| rollback roundtrip | `0.14.7→0.14.8→0.14.7→0.14.8` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。

### 本机全局部署

只有隔离矩阵与 `0.14.7` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.8` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos`、realpath、package root 与安装来源；
- `openlogos --version` 精确为 `0.14.8`；
- package/plugin/asset/schema/Skill/runner identity 与 tarball 逐项一致；
- 在临时 fixture 上跑通「新建 fact 提案可达 `ready-to-delta`」与「虚假 ID 仍被 spec 阶段拦下」两个最小正反例；
- 全局旧文件、缓存入口与任一 `0.14.7` 混合资产均不存在。

部署成功只表示固定 candidate 已安装；不生成 `SMOKE_PASS`，不视为公开发布。

### Smoke 与完成条件

获得独立 smoke 授权后，使用本机全局绝对入口执行 `SMOKE-core-172`，并将逐步证据写入 `logos/resources/verify/smoke-results.jsonl`。

smoke 只在一次性临时项目上操作；**不得触碰本仓或用户其它项目的活跃提案、guard 与 marker**，也不得为构造断言而手工创建 `PLAN_APPROVED`。

### 失败、自愈与回滚

- build/pack/隔离/回滚演练失败：不触碰全局，修复后重新 verify 和制品链。
- 全局安装或身份自检失败：立即使用冻结 `0.14.7` tarball 恢复并核验；无法证明恢复完整时报告全局环境不一致并停止。
- smoke 失败：不得写 `SMOKE_PASS` 或 archive；修复后重新 verify、pack、部署与 smoke，或恢复固定 `0.14.7`。
- 任何阶段都不得为让断言通过而手工写 marker、放宽 spec 阶段校验或改写用户正式文档。

### 完成判据

1. 固定 `0.14.8` tarball identity 与隔离矩阵 PASS；
2. 本机全局 entry/version/package/plugin/asset 全部指向同一 candidate；
3. `0.14.7↔0.14.8` 回滚/恢复可复制且无混装；
4. `SMOKE-core-172` 由真实安装态 runner 唯一 PASS；
5. 死锁解除与强度不降两侧证据同时成立；
6. npm registry、tag、release、官网和 Git 远端均零副作用。

## OpenLogos 0.14.9 merge 准入单点化本机全局部署方案

### 部署目标与授权边界

把「merge 准入判据与 change-lint 同源 + 三处判据单点化 + 门禁可满足性断言」冻结为唯一 `@miniidealab/openlogos@0.14.9` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.8`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须走安装态**：准入收紧的观察面是「一个 lint 不干净的提案能否合入主规格」。源码测试能证明判据正确，但**判据是否随包分发并在装好的 CLI 上生效**只有安装态能证明。更关键的是误伤面——合法提案是否仍能正常 merge，必须在真实 CLI 上跑一遍完整流程才算数。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.8`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash 与最小 `merge` / `change-lint` 行为。
3. 冻结可离线恢复的 `0.14.8` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.9 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.9`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.8`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.8` 构建新字节。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.9` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.9` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| **合法提案不被误拦** | change-lint PASS 的提案能正常 merge 并生成事务——这是收紧后最重要的一条 |
| 准入同源 | 对同一提案，`change-lint` 与 `merge` 的准入结论一致；lint 红则 merge 必红，lint 绿则 merge 必绿 |
| 无信号提案也经预检 | 不带 `baseline_closure` 声明、也无 `[MODIFY]`/`[CREATE]` 标记的不合规提案同样被拒 |
| 阻断可归因 | 拒绝输出逐条含 code、路径、具体字段与 fix_hint；不得只给聚合结论 |
| 诊断点名 | 违规诊断中出现导致失败的实体本身（fact_id / 测试 ID / 文件路径） |
| 围栏提取单点 | 含嵌套围栏的 proposal 下，authority closure 的候选数与 fence-aware 结果一致；多命中产出点名诊断而非静默空集 |
| 测试 ID 语法单点 | 从解包 tarball 的 dist 入口核验语法恰一处定义；已合并规格中每个表格首列 ID 都被接纳 |
| 门禁可满足性 | 每道门的「该阶段合法最小提案」在安装态 CLI 上通过 |
| 零回归 | 既有合规提案的 `change-lint` 结论与 `0.14.8` 逐字一致 |
| rollback roundtrip | `0.14.8→0.14.9→0.14.8→0.14.9` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。**「合法提案不被误拦」失败时必须停止部署并回到实现**——那意味着收紧引入了误伤，是本次最需要防的后果。

### 本机全局部署

只有隔离矩阵与 `0.14.8` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.9` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos` 与 realpath 指向全局 prefix，不指向 workspace；
- `openlogos --version` 精确为 `0.14.9`；
- package / plugin / asset manifest version 全部为 `0.14.9`，无混装。

### Smoke 与完成条件

部署完成后需独立 smoke 授权，执行 `SMOKE-core-173`。runner 必须使用 `command -v openlogos` 解析出的本机全局绝对入口。

### 失败、自愈与回滚

- 隔离矩阵失败：修复后重新 verify / build / pack / install，产生新 candidate identity；不得在旧 tarball 上打补丁。
- 全局部署后发现误伤：立即以固定 `0.14.8` tarball 回滚，并在报告中说明触发条件。
- 任何阶段不得为让断言通过而放宽判据、跳过违规或伪造记录。

### 完成判据

1. 固定 `0.14.9` tarball identity 与隔离矩阵 PASS（含「合法提案不被误拦」）；
2. 本机全局安装态 identity 一致、无混装；
3. `0.14.8↔0.14.9` 回滚/恢复可复制且无混装；
4. `SMOKE-core-173` PASS 且 Gate 3.8 通过；
5. 全程无 npm publish、tag、release、官网或 git push 副作用。

### 追溯

- 需求：AC-MERGEGATE-11（及 01～10 的安装态验证）。
- 功能规格：§2.51.9；场景：S05、S09、S13、S19、S32、S35。
- 安装态：SMOKE-core-173。

## OpenLogos 0.14.10 SQL 分层校验本机全局部署方案

### 部署目标与授权边界

把「SQL delta 分层校验 + 能力缺失降级 + PostgreSQL 权威解析器」冻结为唯一 `@miniidealab/openlogos@0.14.10` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.9`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须走安装态**：本次新增运行时依赖。「解析器是否随包分发、在装好的 CLI 中能否加载」是纯安装态事实——源码测试跑的是 workspace 的 `node_modules`，证明不了 tarball 里有它。这是本次相较以往部署最需要安装态验证的一点。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.9`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash 与最小 SQL 校验行为。
3. 冻结可离线恢复的 `0.14.9` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.10 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.10`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.9`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.9` 构建新字节。

### 新增运行时依赖的冻结与核验

本次首次为 CLI 增加第三个运行时依赖，须额外冻结：

1. 依赖名与**精确版本**（不使用范围符），连同其完整性哈希一并记录；
2. 从**解包后的 tarball**（非 workspace）核验：解析器目录存在、可被 `createRequire(entry)` 加载、解析一段已知 PG DDL 返回 AST；
3. 核验其 `package.json` **无 `postinstall` / `preinstall` 等安装脚本**——安装脚本会在用户机器上执行任意代码，是供应链风险；
4. 记录安装体积增量，并与预期（约 4.4 MB）比对；显著超出须停下核查。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.10` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.10` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| **解析器随包可加载** | 从解包 tarball 的入口加载解析器成功，并对已知 PG DDL 返回 AST——证明它真的随包分发，而非借用 workspace 依赖 |
| **PG delta 可交付** | `tech_stack.database: postgresql` 的项目，结构完整的 `.sql` delta 通过 change-lint L9 与 merge——这是本次最核心的一条 |
| PG 语法错被拒 | 同一项目下语法错误的 `.sql` 仍被拒绝并点名错误位置 |
| **MySQL 降级而非阻断** | `tech_stack.database: mysql` 的项目，结构完整的 `.sql` 通过并产出降级 warning |
| sqlite3 缺失降级 | 在 PATH 无 `sqlite3` 的环境下，SQLite 项目同样通过并留痕，而非判失败 |
| 不跨方言冒充 | PG/MySQL payload 未进入 sqlite 执行路径（可由不产生 sqlite 进程 / 无 sqlite 相关诊断佐证） |
| 结构检查不放宽 | 缺 `CREATE TABLE` / 主键 / 约束 / 索引 / 迁移回滚语义的 payload 在全部方言下仍被拒 |
| 留痕不计违规 | 降级项目的 change-lint 整体通过，warning 出现在 `warnings` 而非 `violations` |
| 零回归 | SQLite 项目在 `sqlite3` 可用时仍走隔离执行，结论与 `0.14.9` 逐字一致 |
| rollback roundtrip | `0.14.9→0.14.10→0.14.9→0.14.10` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。**「PG delta 可交付」与「MySQL 降级而非阻断」失败时必须停止部署并回到实现**——那意味着本次修复没有真正解除阻断。

### 本机全局部署

只有隔离矩阵与 `0.14.9` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.10` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos` 与 realpath 指向全局 prefix，不指向 workspace；
- `openlogos --version` 精确为 `0.14.10`；
- package / plugin / asset manifest version 全部为 `0.14.10`，无混装；
- 解析器存在于全局 package root 下且可加载。

### Smoke 与完成条件

部署完成后需独立 smoke 授权，执行 `SMOKE-core-174`。runner 必须使用 `command -v openlogos` 解析出的本机全局绝对入口。

### 失败、自愈与回滚

- 隔离矩阵失败：修复后重新 verify / build / pack / install，产生新 candidate identity；不得在旧 tarball 上打补丁。
- 全局部署后发现 PG 项目仍被阻断：立即以固定 `0.14.9` tarball 回滚并报告触发条件。
- 依赖体积或安装脚本核查异常：停止部署并核查供应链，不得以「先装上再说」推进。
- 任何阶段不得为让断言通过而放宽判据、跳过违规或伪造记录。

### 完成判据

1. 固定 `0.14.10` tarball identity 与隔离矩阵 PASS（含「PG delta 可交付」与「MySQL 降级而非阻断」）；
2. 解析器随包分发、可加载、无安装脚本，体积增量符合预期；
3. 本机全局安装态 identity 一致、无混装；
4. `0.14.9↔0.14.10` 回滚/恢复可复制且无混装；
5. `SMOKE-core-174` PASS 且 Gate 3.8 通过；
6. 全程无 npm publish、tag、release、官网或 git push 副作用。

### 追溯

- 需求：AC-SQLGATE-09（及 01～08 的安装态验证）。
- 功能规格：§2.52.8、§2.52.9；场景：S35、S39。
- 安装态：SMOKE-core-174。

## OpenLogos 0.14.11 测试切片事务本机全局部署方案

### 部署目标与授权边界

把「测试切片事务权威集中化」冻结为唯一 `@miniidealab/openlogos@0.14.11` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.10`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须走安装态**：新增的是**公共命令面**，且它同时是跨仓消费方的锚点。源码测试证明不了三件事——命令面随包分发且可从全局入口调用；`schema_sha256` / `contract_sha256` 在打包产物中稳定；旧路径（Agent 直接写两产物）在装好的包里确已不可用。**源码里删掉一条路径，与用户装到的包里没有这条路径，是两件事。**

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.10`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash。
3. 冻结可离线恢复的 `0.14.10` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.11 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.11`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.10`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.10` 构建新字节。

### 跨仓锚点的冻结

本次产出同时是跨仓阶段 B 的输入，须额外冻结并记录在案：

1. `openlogos/test-slice-transaction@1` 的 **`schema_sha256`** 与 **`contract_sha256`**；
2. 产生上述哈希的固定 tarball SHA-256 与版本号；
3. 命令面的完整动作集合与各 phase 的 `allowed_actions`。

**跨仓消费方只能锚定上述冻结值**。阶段 A 未产出真实 candidate 前，不得把猜测的 schema 字段或哈希写进消费方提案当作已确认事实。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.11` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.11` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| 命令面随包可用 | `slice transaction status` 可从全局入口调用并返回合法 envelope |
| 契约哈希稳定 | 成功 envelope 的 `schema_sha256` / `contract_sha256` 与冻结值逐字一致 |
| **两产物原子写出** | initial-plan 全链后 `[code]` 段与 manifest 同时存在且 `task_fingerprint` 与实际 `[code]` 一致 |
| **apply 回滚无半写态** | 注入失败后两产物**同时不存在**，事务转 failed 并保留可归因诊断 |
| 恢复事务 slot 收窄 | `manifest-recovery` 下 `required=1`，`[code]` 段字节恒等，仅 manifest 被重写 |
| 整节守恒 | apply 后 `[delta]` / `[deploy]` 段与其 checkbox 状态字节恒等 |
| 归档只读 | 归档提案的写动作被拒且无副作用 |
| 旧路径不可用 | 安装态下不存在 Agent 直接写两产物的可用入口 |
| 零回归 | 既有已完成提案的 verify 判定与 `0.14.10` 逐字一致 |
| rollback roundtrip | `0.14.10→0.14.11→0.14.10→0.14.11` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。**「两产物原子写出」与「apply 回滚无半写态」失败时必须停止部署并回到实现**——它们是不变量 H 唯一的直接证据。

### 本机全局部署

只有隔离矩阵与 `0.14.10` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.11` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos` 与 realpath 指向全局 prefix，不指向 workspace；
- `openlogos --version` 精确为 `0.14.11`；
- package / plugin / asset manifest version 全部为 `0.14.11`，无混装；
- `slice transaction status` 可调用且 envelope 的契约哈希与冻结值一致。

### 自举风险与处置

本仓自身的下一个提案将立即使用新流程，而新 Skill 尚未在实战中验证。这是唯一已知的自举风险，处置方式：

- 部署后的第一个提案由人工全程观察切片阶段，不使用无人值守模式；
- 若新流程在实战中暴露阻断，立即以固定 `0.14.10` 回滚，不在活动提案中途修补；
- 不为「执行期间替换 CLI」设计兼容——该情形只出现在自举开发，由人工处理。

### Smoke 与完成条件

部署完成后需独立 smoke 授权，执行 `SMOKE-core-175`。runner 必须使用 `command -v openlogos` 解析出的本机全局绝对入口。

### 失败、自愈与回滚

- 隔离矩阵失败：修复后重新 verify / build / pack / install，产生新 candidate identity；不得在旧 tarball 上打补丁。
- 全局部署后发现切片流程阻断：立即以固定 `0.14.10` tarball 回滚并报告触发条件。
- 任何阶段不得为让断言通过而放宽判据、跳过违规或伪造记录。

### 完成判据

1. 固定 `0.14.11` tarball identity 与隔离矩阵 PASS（含两条红线）；
2. `schema_sha256` / `contract_sha256` 已冻结并记录，可供跨仓阶段 B 锚定；
3. 本机全局安装态 identity 一致、无混装；
4. `0.14.10↔0.14.11` 回滚/恢复可复制且无混装；
5. `SMOKE-core-175` PASS 且 Gate 3.8 通过；
6. 全程无 npm publish、tag、release、官网或 git push 副作用。

### 追溯

- 需求：AC-SLICETX-12（及 01～11 的安装态验证）。
- 功能规格：§2.53.7、§2.53.10；场景：S09、S13、S19、S28、S32；架构：§四十三.4。
- 安装态：SMOKE-core-175。

## OpenLogos 0.14.12 切片事务终态自校验本机全局部署方案


### 部署目标与授权边界

把「apply 终态自校验 + 终态事务不堵恢复」冻结为唯一 `@miniidealab/openlogos@0.14.12` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.11`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：缺陷位于**已发布的 0.14.11 全局 CLI** 中，RunLogos 现场提案正被它永久锁死在 `plan-slices`。只改代码不部署，现场仍在 0.14.11 上，修复不产生任何实际效果。

**本次为何必须走安装态**：要证明的两件事都只在装好的包里才成立——`apply` 的自校验分支确实位于主路径上（而不是又一个零调用方的导出函数），以及终态事务在场时恢复入口确实可达。源码里接上一条调用，与用户装到的包里跑到这条调用，是两件事。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.11`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash。
3. 冻结可离线恢复的 `0.14.11` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. **回滚制品必须由 `0.14.11` 的实际提交构建，不得用当前工作树打包。** 当前工作树虽然版本串仍是 `0.14.11`，但已包含 `0.14.12` 的修复代码；用它当回滚件，往返演练将验不出任何东西——两端跑的是同一份行为。
5. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.12 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.12`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.11`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.11` 构建新字节。

### 跨仓锚点的连续性

本次不改变 `openlogos/test-slice-transaction@1` 的 schema 字段，仅**收紧 `completed` 的含义**（从「写盘成功」收紧为「写盘成功且判定为 valid」）。因此：

1. `schema_sha256` 与 `contract_sha256` 若因规范文本更新而变化，必须重新冻结并记录**新旧两组值**，供 RunLogos 侧对照；
2. 不做主版本跃迁——字段未变，跃迁会迫使消费方无谓适配；
3. 语义收紧本身必须在部署记录中显式写明：消费方对 `completed` 的既有理解只会变得更强（不再可能拿到非法产物），不需要改代码，但需要知道。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.12` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.12` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| **业务非法 slot 被拦截** | 结构合法但业务非法的 slot 经 seal 后 `apply` **必须失败**；两产物同时恢复到 apply 前字节；`phase=failed`、`classification=recovery_required` |
| **violations 保真** | 失败投影含 `code`/`path`/`message`/`fix_hint`，可定位到具体 `spec_targets` 值与具体 `task_text` 行 |
| **修正后可收敛** | 修正两处后重提 → `completed`，manifest 判 `valid`，全程未删除任何 OpenLogos 拥有的文件 |
| **终态不堵恢复** | 健康 apply 抵达 `completed` 后删除 manifest（**保留事务文件**），仍能创建 `origin=manifest-recovery` 事务，`required=1`、`[code]` 字节恒等 |
| 投影与事实一致 | 终态事务下 detail 不含「（无缺口）」、不对 `allowed_actions=[]` 提示提交内容；`recover` 文案不含不成立前提 |
| 零回归 | 既有 `SMOKE-core-175` 的 initial-plan 全链、写盘失败回滚、`[code]` 冻结、归档只读断言全部保持通过 |
| rollback roundtrip | `0.14.11→0.14.12→0.14.11→0.14.12` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。**「业务非法 slot 被拦截」与「终态不堵恢复」失败时必须停止部署并回到实现**——它们分别是缺陷 A 与缺陷 B 的直接证据。

### 零回归对照（强制，不可省略）

同一矩阵必须在固定 `0.14.11` 上执行一次并**记录其失败点**：

| 矩阵项 | 在 0.14.11 上的预期表现 |
|---|---|
| 业务非法 slot 被拦截 | **失败**——apply 会成功并置 `completed`（缺陷 A） |
| 终态不堵恢复 | **失败**——返回 `origin=initial-plan` 的终态事务（缺陷 B） |

**若矩阵在 0.14.11 上也全过，说明断言是空转，必须重写矩阵而非放行部署。** 这一条不是形式要求：本次缺陷之所以逃过 `SMOKE-core-175`，正是因为既有断言在有缺陷的版本上同样全绿。

### 本机全局部署

只有隔离矩阵、零回归对照与 `0.14.11` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.12` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos` 与 realpath 指向全局 prefix，不指向 workspace；
- `openlogos --version` 精确为 `0.14.12`；
- package / plugin / asset manifest version 全部为 `0.14.12`，无混装；
- `slice transaction status` 可调用且 envelope 的契约哈希与冻结值一致。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回到实现，重新 verify/build/pack。
- 全局安装后行为异常：立即以固定 `0.14.11` tarball 回滚，并报告触发条件与观察到的现象。
- 回滚后必须复核 identity 全部回到 `0.14.11`，未证明「全旧或全新」时阻断后续动作。
- 不得为让矩阵通过而放宽 slot 校验、跳过自校验、手工写产物或删除事务文件。

### 追溯

- 需求：AC-SLICEFIX-01～12。
- 功能规格：§2.53.5.1、§2.53.6.1、§2.53.6.2；架构：§四十三.2.1。
- 安装态：SMOKE-core-176；回归：SMOKE-core-175。

## OpenLogos 0.14.13 读锁竞争假阳性修复本机全局部署方案

### 部署目标与授权边界

把「读路径锁获取有界重试」冻结为唯一 `@miniidealab/openlogos@0.14.13` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.12`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：缺陷位于**已发布的 0.14.12 全局 CLI** 中（2026-09-03 现场与本仓均以 8 并发 status 7 失败原样复现）。只改代码不部署，RunLogos 现场仍在 0.14.12 上，并发假阳性不消除，修复不产生任何实际效果。

**本次为何必须走安装态**：要证明的是**跨进程**并发行为——多个独立 CLI 进程对同一把文件锁的竞争。单进程 UT 里的注入时钟只能证明重试逻辑存在；只有装好的全局包被 N 个真实进程并发执行且全部零退出，才证明修复在用户实际形态下生效。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.12`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash。
3. 冻结可离线恢复的 `0.14.12` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. **回滚制品必须由 `0.14.12` 的实际提交构建，不得用当前工作树打包。** 当前工作树包含 `0.14.13` 的修复代码；用它当回滚件，往返演练与零回归对照将验不出任何东西——两端跑的是同一份行为。
5. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.13 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.13`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.12`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.12` 构建新字节。

### 跨仓合同的连续性

本次不改变命令面、JSON envelope 或任何错误码字段：`baseline_commit_in_progress` 的**语义收窄**（从「锁被占」收窄为「写事务确实在飞行或 journal 不可恢复」）属兼容收敛。RunLogos 侧已按「瞬时错误可恢复」自行止血，上游修复只减少该错误的出现频率；消费方不需要改代码，但需在部署记录中显式写明该收窄。`cli-json-output` / `test-slice-manifest` 等跨仓合同字段与语义零改动。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.13` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.13` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| **并发只读全零退出** | 一次性临时项目内 8 路并发 `openlogos status --format json`（无 writer、无未终结 journal）全部零退出，各输出投影一致，无 `baseline_commit_in_progress` |
| **writer 真持锁仍如实报错** | 人为持有模块锁超过读者预算期间执行 status，仍非零退出且错误码为 `baseline_commit_in_progress`，envelope 合同不变 |
| **写路径 fail-fast 不变** | baseline-seed `begin`/`commit` 在锁被占时立即失败，无等待迹象 |
| 零回归 | 既有 `SMOKE-core-176` 的切片事务断言与既有 status/next 单路径行为全部保持通过 |
| rollback roundtrip | `0.14.12→0.14.13→0.14.12→0.14.13` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。**「并发只读全零退出」失败时必须停止部署并回到实现**——它是本次缺陷的直接证据。

### 零回归对照（强制，不可省略）

同一矩阵必须在固定 `0.14.12` 上执行一次并**记录其失败点**：

| 矩阵项 | 在 0.14.12 上的预期表现 |
|---|---|
| 并发只读全零退出 | **失败**——8 并发中多路以 `baseline_commit_in_progress` 非零退出（缺陷本身） |
| writer 真持锁仍如实报错 | 通过（该行为两版本一致） |

**若矩阵在 0.14.12 上也全过，说明并发断言是空转（并发度不足或时序未撞锁），必须重写矩阵而非放行部署。**

### 本机全局部署

只有隔离矩阵、零回归对照与 `0.14.12` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.13` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos` 与 realpath 指向全局 prefix，不指向 workspace；
- `openlogos --version` 精确为 `0.14.13`；
- package / plugin / asset manifest version 全部为 `0.14.13`，无混装。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回到实现，重新 verify/build/pack。
- 全局安装后行为异常：立即以固定 `0.14.12` tarball 回滚，并报告触发条件与观察到的现象。
- 回滚后必须复核 identity 全部回到 `0.14.12`，未证明一致前阻断后续动作。
- 不得为让矩阵通过而降低并发度、延长读临界区外的人工间隔、放宽断言或跳过零回归对照。

### 追溯

- 需求：AC-READLOCK-01～08。
- 功能规格：§2.54；架构：§四.B。
- 安装态：SMOKE-core-177；回归：SMOKE-core-176。

## OpenLogos 0.14.14 单切片终态判定修复本机全局部署方案

### 部署目标与授权边界

把「终态守门区分判定器不适用与判定为非法」冻结为唯一 `@miniidealab/openlogos@0.14.14` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.13`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：缺陷位于**已发布的 0.14.13 全局 CLI** 中，跨仓消费方 RunLogos 的单切片提案（`fix-transient-errorcode-classification-authority`）正被它阻断在 `plan-slices`——两 slot 已 sealed，apply 必然回滚。只改代码不部署，现场仍在 0.14.13 上，阻断不解除。

**本次为何必须走安装态**：要证明的是装好的包在真实 CLI 进程里对单切片放行——判据形如「不适用即放行」，源码级一行改动极易被后续无声退化；且零回归对照（0.14.13 上必须失败）只有安装态才能构造。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.13`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash。
3. 冻结可离线恢复的 `0.14.13` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. **回滚制品必须由 `0.14.13` 的实际部署提交构建（git worktree checkout），不得用当前工作树打包。** 当前工作树已含 `0.14.14` 的修复代码；用它当回滚件，零回归对照与往返演练将验不出任何东西。
5. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.14 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.14`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.13`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.13` 构建新字节。

### 跨仓合同的连续性

`openlogos/test-slice-transaction@1` 的 schema、字段与 slot 契约零变化，仅**放宽 `completed` 的达成条件**（从「判定器判 valid」放宽为「判定器未给出负面结论」）。因此：

1. 不做主版本跃迁——字段未变，且只放行此前被误拒的合法场景，不收紧任何既有行为，消费方无需适配；
2. 若根规范文本更新使 `schema_sha256` / `contract_sha256` 变化，必须重新冻结并记录**新旧两组值**，供 RunLogos 侧对照；
3. 语义放宽必须在部署记录中显式写明：消费方对 `completed` 的既有理解不受收紧，单切片提案自 0.14.14 起可正常写出 `[code]`。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.14` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.14` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| **单切片 apply 达 completed** | 临时 spec-complete 提案提交单切片 slot → seal → apply → `completed`；`[code]` 正确写出、manifest 落盘、输出不含 `unknown` |
| **多切片零回归** | 两切片健康全链 `completed`；业务非法 slot 仍整体回滚、violations 保真且非零 |
| **终态不堵恢复（多切片形态）** | 多切片健康提案 completed 后删 manifest（保留事务文件），仍可创建 `origin=manifest-recovery` 事务、`required=1`、`[code]` 字节恒等；单切片下判定器按设计不适用、manifest 惰性，删除后不产生恢复事务属正确形态 |
| 零回归 | 既有 `SMOKE-core-176` 的矩阵断言与 `SMOKE-core-177` 的并发断言全部保持通过 |
| rollback roundtrip | `0.14.13→0.14.14→0.14.13→0.14.14` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。**「单切片 apply 达 completed」与「多切片零回归」失败时必须停止部署并回到实现**——前者是缺陷的直接证据，后者说明放宽越界。

### 零回归对照（强制，不可省略）

同一矩阵必须在固定 `0.14.13` 上执行一次并**记录其失败点**：

| 矩阵项 | 在 0.14.13 上的预期表现 |
|---|---|
| 单切片 apply 达 completed | **失败**——apply 整体回滚并报「判为 unknown，已整体回滚：0 条违规」（缺陷本身） |
| 多切片零回归 / 业务非法拦截 | 通过（该行为两版本一致） |

**若矩阵在 0.14.13 上也全过，说明断言是空转，必须重写矩阵而非放行部署。**

### 本机全局部署

只有隔离矩阵、零回归对照与 `0.14.13` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.14` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos` 与 realpath 指向全局 prefix，不指向 workspace；
- `openlogos --version` 精确为 `0.14.14`；
- package / plugin / asset manifest version 全部为 `0.14.14`，无混装。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回到实现，重新 verify/build/pack。
- 全局安装后行为异常：立即以固定 `0.14.13` tarball 回滚，并报告触发条件与观察到的现象。
- 回滚后必须复核 identity 全部回到 `0.14.13`，未证明一致前阻断后续动作。
- 不得为让矩阵通过而放宽业务非法拦截、跳过自校验、手工写产物或删除事务文件。

### 追溯

- 需求：AC-VERDICT-01～07。
- 功能规格：§2.55；架构：§四十三.2.1；根规范：`spec/test-slice-manifest.md` §2.2.1。
- 安装态：SMOKE-core-178；回归：SMOKE-core-176、SMOKE-core-177。

## OpenLogos 0.14.15 切片重划本机全局部署方案

### 部署目标与授权边界

把「已完成切片规划的受控重划」冻结为唯一 `@miniidealab/openlogos@0.14.15` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.14`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：缺口位于**已发布的 0.14.14 全局 CLI** 中——`completed` 无出边，RunLogos 的 `fix-canonical-ledger-id-discipline` 规划被证伪后卡死。只改代码不部署，现场仍在 0.14.14 上，阻断不解除。

**本次为何必须走安装态**：重划是动作准入、留痕、归档、marker 作废与产物整体替换的多步组合，任何一步在源码级被无声退化都会让出口重新消失；零回归对照（0.14.14 上 `reopen` 必须被拒）也只有安装态能构造。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.14`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash。
3. 冻结可离线恢复的 `0.14.14` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. **回滚制品必须由 `0.14.14` 的实际部署提交构建（git worktree checkout），不得用当前工作树打包。** 当前工作树已含 `0.14.15` 的修复代码；用它当回滚件，零回归对照与往返演练将验不出任何东西。
5. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.15 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.15`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.14`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.14` 构建新字节。

### 跨仓合同的连续性

`openlogos/test-slice-transaction@1` 的 schema、字段与 slot 契约零变化，仅**扩充 `completed` 的 `allowed_actions` 域**（新值 `reopen`）。因此：

1. 不做主版本跃迁——已发布 JSON schema 未枚举切片事务动作域，无校验破坏；本次只增加此前不存在的合法出路，不收紧任何既有行为；
2. 若根规范文本更新使 `schema_sha256` / `contract_sha256` 变化，必须重新冻结并记录**新旧两组值**，供 RunLogos 侧对照；
3. 部署记录须显式写明：`completed` 自 0.14.15 起携带 `reopen` 出边，消费方的动作→子命令映射应纳入该动作（未纳入前忽略之即可，不影响既有流程）。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.15` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.15` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| **重划全链** | completed → `reopen --reason` → collecting（`required=2`）→ 提交不同划分 → seal/apply → completed；留痕含旧 `transaction_id`、旧事务归档、marker 作废语义正确 |
| **产物整体替换** | 重开后 apply 前两产物保持旧值；apply 后完全为新划分、无旧残留、manifest sha 变化 |
| **未重开零回归** | 不执行 `reopen` 的 completed 行为与 0.14.14 逐项一致（submit-content/abort 仍被拒） |
| 既有能力零回归 | 0.14.14 单切片 apply、0.14.12 业务非法拦截与终态不堵恢复、`SMOKE-core-176`/`SMOKE-core-178` 矩阵断言全部保持通过 |
| rollback roundtrip | `0.14.14→0.14.15→0.14.14→0.14.15` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。**「重划全链」与「产物整体替换」失败时必须停止部署并回到实现**——前者是缺口的直接证据，后者意味着半新半旧（比无法重划更坏）。

### 零回归对照（强制，不可省略）

同一矩阵必须在固定 `0.14.14` 上执行一次并**记录其失败点**：

| 矩阵项 | 在 0.14.14 上的预期表现 |
|---|---|
| 重划全链 | **失败**——`reopen` 被拒（动作不可用），completed 后 submit-content/abort 被拒的锁死现场复现（缺口本身） |
| 未重开零回归 / 既有能力 | 通过（该行为两版本一致） |

**若矩阵在 0.14.14 上也能重开，说明断言是空转，必须重写矩阵而非放行部署。**

### 本机全局部署

只有隔离矩阵、零回归对照与 `0.14.14` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.15` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos` 与 realpath 指向全局 prefix，不指向 workspace；
- `openlogos --version` 精确为 `0.14.15`；
- package / plugin / asset manifest version 全部为 `0.14.15`，无混装。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回到实现，重新 verify/build/pack。
- 全局安装后行为异常：立即以固定 `0.14.14` tarball 回滚，并报告触发条件与观察到的现象。
- 回滚后必须复核 identity 全部回到 `0.14.14`，未证明一致前阻断后续动作。
- 不得为让矩阵通过而放宽准入、跳过留痕、手工写产物或删除事务文件。

### 追溯

- 需求：AC-REPLAN-01～10。
- 功能规格：§2.56；架构：§四十四；根规范：`spec/test-slice-manifest.md` §2.4。
- 安装态：SMOKE-core-179；回归：SMOKE-core-176、SMOKE-core-178。

## OpenLogos 0.14.16 勘误散文订正通道本机全局部署方案

### 部署目标与授权边界

把「勘误提案的 deployment/smoke 散文订正通道」冻结为唯一 `@miniidealab/openlogos@0.14.16` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.15`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：缺口位于**已发布的 0.14.15 全局 CLI** 的闭包 evaluator 中——docs-only 勘误提案的 deployment/smoke 散文订正在现场仍被 disposition 检查拒绝，已知错误文本只能滞留搭车。只改代码不部署，现场仍在 0.14.15 上，缺口不闭合。

**本次为何必须走安装态**：change-lint L9 与 merge 准入是安装态 CLI 门，例外判据（仅 MODIFIED 块 + ID 守恒相等）在源码级被无声退化即形同虚设；零回归对照（errata 形态在 0.14.15 上必须被拒）也只有安装态才能构造。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.15`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash。
3. 冻结可离线恢复的 `0.14.15` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. **回滚制品必须由 `0.14.15` 的实际部署提交构建（git worktree checkout），不得用当前工作树打包。** 当前工作树已含 `0.14.16` 的修复代码；用它当回滚件，零回归对照与往返演练将验不出任何东西。
5. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.16 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.16`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.15`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.15` 构建新字节。

### 跨仓合同的连续性

change-lint / merge 的 violation 合同 schema 与 `openlogos/test-slice-transaction@1` 等跨仓合同**零变化**，仅**放宽 deployment/smoke disposition 的准入**（`deployment_required=false` 下新增受控 errata 散文订正形态）。因此：

1. 不做主版本跃迁——字段与 exit code 语义未变，且只放行此前被拒的合法勘误形态，不收紧任何既有行为，消费方无需适配；
2. 若根规范文本更新使相关 schema/contract hash 变化，必须重新冻结并记录**新旧两组值**，供 RunLogos 侧对照；
3. 部署记录须显式写明：docs-only 勘误提案自 0.14.16 起可携带 deployment/smoke 散文订正 delta（判据见功能规格 §2.57.1），其余形态维持 `deployment_required=true` 硬绑不变。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.16` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.16` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| **errata 放行正例** | 临时 launched 项目构造 docs-only 勘误提案（deployment/smoke 散文订正 delta：仅 MODIFIED 块、目标 ID 守恒相等），`change-lint` exit 0、merge 准入放行 |
| **errata fail-closed 反例** | 同夹具的违例变体（ID 增删 / 含 ADDED 块 / CREATE）逐一被拒，violation 可归因；无需部署提案携带 `[deploy]` section 仍被拒 |
| **既有能力零回归** | `deployment_required=true` 提案的 deployment/smoke 判定、既有 SKIP 判定、0.14.14 单切片 apply、0.14.15 重划全链与 `SMOKE-core-176`/`SMOKE-core-178`/`SMOKE-core-179` 矩阵断言全部保持通过 |
| rollback roundtrip | `0.14.15→0.14.16→0.14.15→0.14.16` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。**「errata 放行正例」与「errata fail-closed 反例」失败时必须停止部署并回到实现**——前者是缺口的直接证据，后者意味着放宽越界（实质变更混入无部署提案，比无法勘误更坏）。

### 零回归对照（强制，不可省略）

同一矩阵必须在固定 `0.14.15` 上执行一次并**记录其失败点**：

| 矩阵项 | 在 0.14.15 上的预期表现 |
|---|---|
| errata 放行正例 | **失败**——docs-only 勘误的 deployment/smoke delta 被 disposition 检查拒绝（缺口本身） |
| errata fail-closed 反例 / 既有能力 | 通过（拒绝语义与既有行为两版本一致） |

**若正例在 0.14.15 上也放行，说明断言是空转，必须重写矩阵而非放行部署。**

### 本机全局部署

只有隔离矩阵、零回归对照与 `0.14.15` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.16` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos` 与 realpath 指向全局 prefix，不指向 workspace；
- `openlogos --version` 精确为 `0.14.16`；
- package / plugin / asset manifest version 全部为 `0.14.16`，无混装。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回到实现，重新 verify/build/pack。
- 全局安装后行为异常：立即以固定 `0.14.15` tarball 回滚，并报告触发条件与观察到的现象。
- 回滚后必须复核 identity 全部回到 `0.14.15`，未证明一致前阻断后续动作。
- 不得为让矩阵通过而放宽判据、跳过守恒点数、手工写产物或伪造夹具结论。

### 追溯

- 需求：AC-ERRATA-01～05。
- 功能规格：§2.57；根规范：`spec/baseline-closure.md` §7；场景：S39 勘误散文订正通道（EX-ERRATA-1/2）。
- 安装态：SMOKE-core-180；回归：SMOKE-core-176、SMOKE-core-178、SMOKE-core-179。

## OpenLogos 0.14.17 合并事务终态出路本机全局部署方案

### 部署目标与授权边界

把「合并事务终态出路（spec-mutability）」冻结为唯一 `@miniidealab/openlogos@0.14.17` npm tarball，先在隔离 prefix 完成正反例与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.16`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：三个死锁面位于**已发布的 0.14.16 全局 CLI** 的合并事务状态机中——abort/fatal/completed 终态在现场只能靠人工删事务文件脱困。只改代码不部署，现场仍在 0.14.16 上，死锁面不消除。

**本次为何必须走安装态**：终态出路是准入、留痕、归档、作废与重建的多步组合，任何一步在源码级被无声退化都会让出路重新消失；零回归对照（三个死锁面在 0.14.16 上必须锁死复现）也只有安装态才能构造。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.16`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash。
3. 冻结可离线恢复的 `0.14.16` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. **回滚制品必须由 `0.14.16` 的实际部署提交构建（git worktree checkout 或沿用其部署窗口冻结件），不得用当前工作树打包。** 当前工作树已含 `0.14.17` 的修复代码；用它当回滚件，零回归对照与往返演练将验不出任何东西。
5. 部署输入必须绑定可追溯 source commit 或完整 source hash 集合。

### 0.14.17 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 等随包 plugin manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.17`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.16`，并同步更新以字面量钉住候选版本的发布身份 tripwire 断言。

禁止继续以 `0.14.16` 构建新字节。

### 跨仓合同的连续性

`openlogos/merge-transaction@1` 的字段与 exit code **零变化**，仅**扩充终态 allowed_actions**（`completed`→`reopen`、fatal `failed`→`abort`）与消费者动作映射（`reopen`→`reopen`）。因此：

1. 不做主版本跃迁——只增加此前不存在的合法出路，不收紧任何既有行为；消费方未纳入 `reopen` 前忽略之即可（0.14.15 切片 reopen 同一先例）；
2. 若根规范文本更新使 `schema_sha256` / `contract_sha256` 变化，必须重新冻结并记录**新旧两组值**，供 RunLogos 侧对照；
3. 部署记录须显式写明：`completed` 自 0.14.17 起携带 `reopen` 出边、fatal `failed` 携带 `abort` 出边，终态事务不再占用活跃名额。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 而非 workspace/source 入口核对 CLI entry、`0.14.17` version、根规范、Skill、plugin/cache、smoke runner 与 reporter 资产。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵

使用 `mktemp -d` 创建一次性 npm prefix，安装固定 `0.14.17` tarball，并从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset/schema/Skill hash 全部来自固定 tarball，无 workspace link |
| **abort 重建** | 临时项目构造提案 → merge → abort → 重跑 merge：终态归档让位、新事务新 id/plan；修正 delta 后可全链 completed |
| **completed 重开全链** | completed + SPEC_MERGED → `reopen --reason --confirm-spec-merged`：留痕/归档/作废齐备 → 修正 delta 重合并 → SPEC_MERGED 重写；未附确认被拒零副作用 |
| **fail-closed 反例** | 空 reason / 非 completed 执行 reopen / completed 未确认直接重跑 merge，逐一被拒且零副作用 |
| **既有能力零回归** | seal/apply/preflight/receipt 判据、0.14.2 preflight-reopen、非终态幂等返回、abort 既有拒绝面与 `SMOKE-core-176`/`SMOKE-core-178`/`SMOKE-core-179`/`SMOKE-core-180` 矩阵断言全部保持通过 |
| rollback roundtrip | `0.14.16→0.14.17→0.14.16→0.14.17` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。**「abort 重建」与「completed 重开全链」失败时必须停止部署并回到实现**——前者是死锁面①的直接证据，后者是缺口①未修的直接证据。

### 零回归对照（强制，不可省略）

同一矩阵必须在固定 `0.14.16` 上执行一次并**记录其失败点**：

| 矩阵项 | 在 0.14.16 上的预期表现 |
|---|---|
| abort 重建 | **失败**——重跑 merge 原样返回 aborted 投影、无法重建（死锁面①本身） |
| completed 重开全链 | **失败**——reopen 动作不可用（缺口①本身） |
| fail-closed 反例 / 既有能力 | 通过（拒绝与既有行为两版本一致） |

**若矩阵在 0.14.16 上也能重建或重开，说明断言是空转，必须重写矩阵而非放行部署。**

### 本机全局部署

只有隔离矩阵、零回归对照与 `0.14.16` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.17` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos` 与 realpath 指向全局 prefix，不指向 workspace；
- `openlogos --version` 精确为 `0.14.17`；
- package / plugin / asset manifest version 全部为 `0.14.17`，无混装。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回到实现，重新 verify/build/pack。
- 全局安装后行为异常：立即以固定 `0.14.16` tarball 回滚，并报告触发条件与观察到的现象。
- 回滚后必须复核 identity 全部回到 `0.14.16`，未证明一致前阻断后续动作。
- 不得为让矩阵通过而放宽准入、跳过留痕/归档、手工删事务文件或伪造 marker。

### 追溯

- 需求：AC-MTXOUT-01～07。
- 功能规格：§2.58；架构：§三十四、§四十五；根规范：`spec/change-management.md`、`spec/cli-json-output.md` 终态出路修订。
- 安装态：SMOKE-core-181；回归：SMOKE-core-176、SMOKE-core-178、SMOKE-core-179、SMOKE-core-180。

## OpenLogos 0.14.18 Cursor 三件套补齐本机全局部署方案

### 部署目标与授权边界

把「Cursor 三件套补齐（原生 Skills、hooks 合并写入、部分强度门禁）」冻结为唯一 `@miniidealab/openlogos@0.14.18` npm tarball，先在隔离 prefix 完成含**真实 cursor-agent CLI** 的行为矩阵与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.17`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：cursor 三件套资产（cursor-plugin-template、hooks 接线 runtime）全部随 npm 包分发；不部署则任何 cursor 项目 `sync` 后仍是 0.14.17 的降级档 `.mdc` 转换。

**本次为何必须走安装态 + 真实宿主**：cursor-agent CLI 的 hook 事件覆盖面（sessionStart / beforeShellExecution / afterFileEdit 等）是 2026-04 官方论坛口径的**输入假设**，只有真实 cursor-agent 实测才能消解时效风险；Skills 发现、`disable-model-invocation` 显式命令与 hooks stdin/stdout 契约也只能由真实宿主证明。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.17`：`command -v openlogos`、realpath、npm prefix、package root、package/plugin/asset manifest version/hash。
3. 冻结可离线恢复的 `0.14.17` tarball、SHA-256 与可复制安装命令；没有固定回滚制品或回滚自检失败时不得覆盖全局。
4. 回滚制品必须由 `0.14.17` 的实际部署提交构建，不得用当前工作树打包。
5. 本机具备真实 cursor-agent CLI：记录其绝对路径、版本与新 session 启动证据；不可执行时部署停止（不得以 mock 或直接调用 runtime 冒充宿主）。
6. 使用一次性 workspace 与隔离 HOME/`.cursor` 根验证，不读取真实用户 Cursor 配置。

### 0.14.18 版本与制品身份

实现阶段必须同步以下 identity 后再 build/pack：

- CLI `package.json` 与 lockfile 根包版本；
- Claude/Codex/ZCode/Qoder/WorkBuddy 及新增 Cursor 随包 plugin/资产模板 manifest 版本；
- package asset manifest、managed asset hash 与需要携带版本的 schema/golden/runner 元数据；
- `openlogos --version` 编译输出与 tarball 包名版本；
- `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.18`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.17`，并同步更新发布身份 tripwire 断言。

禁止继续以 `0.14.17` 构建新字节。

### 构建与 Tarball 冻结

1. 在仓库真实 CLI package 执行完整 test/build/package-assets 流程。
2. 执行真实 `npm pack`，记录 tarball 绝对路径、文件名、字节数、文件清单与 SHA-256；后续隔离、全局与恢复安装只能使用该固定 tarball。
3. 从解包后的 tarball 核对 CLI entry、`0.14.18` version、cursor-plugin-template 全部资产（Skills、commands 形式 Skills、change-reviewer subagent、hooks 模板与 runtime 接线）、根规范 `spec/cursor-plugin.md`、既有宿主资产与 reporter。
4. 对 tarball 运行 manifest/hash 自检；任何重新 pack 都产生新 candidate identity。

### 隔离 Prefix 行为矩阵（含真实 cursor-agent）

使用 `mktemp -d` 创建一次性 npm prefix 与隔离 `.cursor` 根，安装固定 `0.14.18` tarball，从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/plugin/asset hash 全部来自固定 tarball，无 workspace link |
| **cursor 三件套 init/adopt** | `init --ai-tool cursor` 与存量 fixture `adopt`：Skills/subagent/hooks 托管条目落盘读回、用户资产 preserved、guard 部分强度提示行在场 |
| **托管 .mdc 迁移** | 历史 `.mdc` fixture 一次 sync 完成迁移；用户自有 rules 保留；重复 sync unchanged 收敛 |
| **真实宿主 Skills/命令发现** | 新 cursor-agent session 可发现 OpenLogos Skills，`/<command>` 显式触达 |
| **sessionStart 实测** | 新 session 注入磁盘阶段上下文；实测记录 CLI hook 事件覆盖面清单（写入部署报告） |
| **门禁实测** | delta-writing 下允许写入放行；越界 shell 写入 deny + 完整原因；越界原生编辑收到事后检测报告且文件确已修改（如实未阻断） |
| **hooks.json 合并保真** | 预置用户条目 fixture：init/sync 前后用户条目字节不变；损坏 hooks.json fail loud 零写入 |
| **既有宿主零回归** | claude-code/opencode/codex/zcode/qoder/workbuddy 最小回归矩阵保持通过 |
| rollback roundtrip | `0.14.17→0.14.18→0.14.17→0.14.18` 每阶段 entry/version/assets/行为对应固定制品，无混装 |

隔离矩阵任一失败不得覆盖本机全局。**「sessionStart 实测」或「门禁实测」失败时必须停止部署并回到实现**——若实测发现 cursor-agent 当前版本 hook 事件覆盖面与输入假设不符（如 sessionStart 不触发），属于能力假设失效，须回提案层修订而非放宽断言。

### 零回归对照（强制，不可省略）

cursor 相关矩阵项必须在固定 `0.14.17` 上执行一次并记录其表现：

| 矩阵项 | 在 0.14.17 上的预期表现 |
|---|---|
| cursor 三件套 init | **降级档**——只产 `.cursor/rules/*.mdc` + AGENTS.md，无 Skills/subagent/hooks（降级事实本身） |
| 托管 .mdc 迁移 | **不存在**——sync 继续刷新 .mdc |
| 既有宿主回归 | 通过（两版本一致） |

若 0.14.17 上也能部署三件套，说明矩阵空转，必须重写矩阵而非放行部署。

### 本机全局部署

只有隔离矩阵、零回归对照与 `0.14.17` 回滚演练全部 PASS，且用户明确授权本机部署后，才把同一 SHA-256 的 `0.14.18` tarball 安装到已冻结 npm global prefix。必须在新 shell 中清除命令 hash 并复核：

- `command -v openlogos` 与 realpath 指向全局 prefix，不指向 workspace；
- `openlogos --version` 精确为 `0.14.18`；
- package / plugin / asset manifest version 全部为 `0.14.18`，无混装。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回到实现，重新 verify/build/pack。
- 全局安装后行为异常：立即以固定 `0.14.17` tarball 回滚，并报告触发条件与观察到的现象。
- 回滚后必须复核 identity 全部回到 `0.14.17`；回滚不触碰任何项目的 `.cursor/**` 用户资产。
- 不得为让矩阵通过而虚标 capability、跳过真实宿主实测或伪造 hook 事件覆盖面记录。

### 追溯

- 需求：Cursor 完整宿主集成需求「部署与非目标」。
- smoke：SMOKE-core-182～SMOKE-core-189。

## OpenLogos 0.14.19 merge 流程契约自洽本机全局部署方案

### 部署目标与授权边界

把「merge 前沿事务事实（方案 A）+ 后置条件二分 + 投影必挂 + 存量事务 fail-closed + 错误码验收」冻结为唯一 `@miniidealab/openlogos@0.14.19` npm tarball，先在隔离 prefix 完成行为矩阵与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.18`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：flow 死区存在于**已发布的 0.14.18 全局 CLI**——现场（本仓与 RunLogos driver）merge 后前沿冻结只能靠人为跳过。不部署则死区不消除、RunLogos 提案 `fix-driver-merge-transaction-contract-alignment` 的跨仓验收无法闭合。

**本次为何必须走安装态**：前沿推进是 flow 规格（随包 `spec/flow/launched.yaml`）+ flow-derive 编译产物 + step 注册表的组合行为；两处判据一致性与「merge → 事务 → apply → SPEC_MERGED → step 前进」全链只有安装态能构造；零回归对照（0.14.18 上必须锁死复现死区）同理。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.18`：`command -v openlogos`、realpath、npm prefix、package/plugin/asset manifest version/hash。
3. 固定回滚制品：`logos/resources/verify/deployment-artifacts/cursor-adapter-parity/miniidealab-openlogos-0.14.18.tgz`（SHA-256 `070ab5622b02129bf20bfae0ec38415fd5058ce32fe90912a21ec7c7c77f534a`，0.14.18 部署窗口冻结件）；回滚自检失败时不得覆盖全局。
4. 部署输入绑定可追溯 source commit。

### 0.14.19 版本与制品身份

实现阶段必须同步：CLI `package.json` 与 lockfile 根包版本；全部随包 plugin/资产模板 manifest 版本；package asset manifest 与携带版本的 schema/golden/runner 元数据；`openlogos --version` 编译输出与 tarball 包名版本；`LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.19`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.18`，并同步发布身份 tripwire 断言。禁止继续以 `0.14.18` 构建新字节。

### 构建与 Tarball 冻结

1. 仓库真实 CLI package 完整 test/build/package-assets 流程；真实 `npm pack`，记录 tarball 路径、字节数、清单与 SHA-256。
2. 从解包 tarball 核对 CLI entry、`0.14.19` version、`spec/flow/launched.yaml` 的新 `done_when`、根规范更新与 reporter 资产。
3. 任何重新 pack 产生新 candidate identity。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 `0.14.19` tarball，从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/asset hash 全部来自固定 tarball，无 workspace link |
| **跨组件全链（核心验收）** | 临时 launched 项目：`merge` 开事务 → `status/next` 即刻 `merge-generated` + `next_node: apply-merge` + `data.merge_transaction` 必挂 → submit-content ×N → seal → apply → `SPEC_MERGED` → `status/next` 前沿越过 merge 段 |
| **merge 幂等与终态** | 非终态重跑 merge 幂等返回、前沿不回退；abort 后重跑归档让位重建、前沿仍 merge-generated |
| **后置条件二分** | no-delta 提案 merge 当场 `SPEC_MERGED` 前沿即进；收尾提示为事务引导（无 MERGE_PROMPT.md 字样） |
| **错误码验收** | 存量失配事务 fixture → 稳定码 + 双方摘要 + remediation；status/next 既有失败路径逐一结构化 `error.code` |
| **legacy 兼容** | legacy 测试模式 marker 路径 done_when 兼容通过（0.13.x 合同回归） |
| **既有能力零回归** | seal/apply/preflight/receipt、0.14.17 终态出路（SMOKE-core-181 断言族）、切片/verify 链路保持通过 |
| rollback roundtrip | `0.14.18→0.14.19→0.14.18→0.14.19` 每阶段 identity 与行为对应固定制品，无混装 |

### 零回归对照（强制，不可省略）

跨组件全链矩阵项必须在固定 `0.14.18` 上执行一次并记录：

| 矩阵项 | 在 0.14.18 上的预期表现 |
|---|---|
| merge 开事务后 status/next | **死区**——`proposal_step` 停 `ready-to-merge`、`next_node` 停 `generate-merge-prompt`（死区本身） |
| apply 后 | `SPEC_MERGED` 在场则前沿越过（旧行为一致） |

若 0.14.18 上前沿也能随开事务推进，说明矩阵空转，必须重写矩阵而非放行部署。

### 本机全局部署

隔离矩阵、零回归对照与 `0.14.18` 回滚演练全部 PASS，且用户明确授权后，把同一 SHA-256 的 `0.14.19` tarball 安装到已冻结 npm global prefix；新 shell 复核 entry/realpath/version 与 manifest 全同源 `0.14.19`。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回实现，重新 verify/build/pack。
- 全局安装后行为异常：以固定 `0.14.18` tarball 回滚并复核 identity 全回 `0.14.18`。
- 不得为让矩阵通过而放宽 done_when、伪造事务文件或跳过零回归对照。

### 追溯

- 需求：merge 流程契约自洽需求「部署与非目标」。
- smoke：SMOKE-core-190。

## OpenLogos 0.14.20 reopen 前滚修复本机全局部署方案

### 部署目标与授权边界

把「reopen 后 test change set 提案级前滚合并」冻结为唯一 `@miniidealab/openlogos@0.14.20` npm tarball，先在隔离 prefix 完成行为矩阵与回滚演练，再在 verify PASS 且用户明确授权后覆盖本机全局 `openlogos@0.14.19`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：缺陷存在于**已发布的 0.14.19 全局 CLI**——现场任何 reopen 后的提案被迫单切、owned 维度失真；跨仓 RunLogos driver 消费的也是安装态 CLI。

**本次为何必须走安装态**：前滚读取的是安装态 apply 路径在提案目录产生的真实产物链（`MERGE_REOPENS.jsonl` + 归档 receipt + `SPEC_MERGED`）；「reopen → 幂等重合并 → 前滚 → 多切片校验」全链只有安装态能构造；零回归对照（0.14.19 上必须复现空 change set）同理。

### 部署前置与冻结事实

1. 本提案全部 Delta 已 merge，代码切片与 UT/ST 已真实实现并由 OpenLogos reporter 报告，`openlogos verify` 为 PASS。
2. 冻结当前本机全局 `0.14.19`：`command -v openlogos`、realpath、npm prefix、package/plugin/asset manifest version/hash。
3. 固定回滚制品：`logos/resources/verify/deployment-artifacts/fix-merge-flow-transaction-contract/miniidealab-openlogos-0.14.19.tgz`（SHA-256 `ad6575ded72996f9d4bd2b820c96f5358826cc97bd9f1d57f9f08b76bd8109c3`，0.14.19 部署窗口冻结件）；回滚自检失败时不得覆盖全局。
4. 部署输入绑定可追溯 source commit。

### 0.14.20 版本与制品身份

实现阶段必须同步：CLI `package.json` 与 lockfile 根包版本；全部随包 plugin/资产模板 manifest 版本；package asset manifest 与携带版本的 schema/golden/runner 元数据；`openlogos --version` 编译输出与 tarball 包名版本；`LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.20`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.19`，并同步发布身份 tripwire 断言。禁止继续以 `0.14.19` 构建新字节。

### 构建与 Tarball 冻结

1. 仓库真实 CLI package 完整 test/build/package-assets 流程；真实 `npm pack`，记录 tarball 路径、字节数、清单与 SHA-256。
2. 从解包 tarball 核对 CLI entry、`0.14.20` version 与 reporter 资产。
3. 任何重新 pack 产生新 candidate identity。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 `0.14.20` tarball，从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/asset hash 全部来自固定 tarball，无 workspace link |
| **reopen 前滚全链（核心验收）** | 临时 launched 项目：首次 merge 全链 completed（changed 含全部新增 ID）→ reopen --confirm-spec-merged → 仅修正非测试目标、其余 delta 幂等 → 重合并 → `SPEC_MERGED.changed_test_ids` 仍含首轮全部 ID → 多切片 manifest owned 校验通过 |
| **removed 后写胜出** | 本轮删除首轮 ID 的重合并：该 ID 出现在 removed、不在 changed |
| **失配 fail-closed** | 篡改归档 receipt 身份 → seal/apply 稳定拒绝并点名路径 |
| **无留痕零回归** | 未 reopen 的提案全链行为与 0.14.19 一致（change set 逐字节等价） |
| **既有能力零回归** | merge 前沿事务事实（SMOKE-core-190 断言族）、seal/apply/preflight/receipt、切片/verify 链路保持通过 |
| rollback roundtrip | `0.14.19→0.14.20→0.14.19→0.14.20` 每阶段 identity 与行为对应固定制品，无混装 |

### 零回归对照（强制，不可省略）

reopen 前滚矩阵项必须在固定 `0.14.19` 上执行一次并记录：

| 矩阵项 | 在 0.14.19 上的预期表现 |
|---|---|
| reopen 后部分幂等重合并 | **空 change set 复现**——`changed_test_ids` 为空或缺失首轮 ID（缺陷本身） |
| 未 reopen 的提案 | change set 与 0.14.20 一致（旧行为保持） |

若 0.14.19 上 changed 也保持提案级完整，说明矩阵空转，必须重写矩阵而非放行部署。

### 本机全局部署

隔离矩阵、零回归对照与 `0.14.19` 回滚演练全部 PASS，且用户明确授权后，把同一 SHA-256 的 `0.14.20` tarball 安装到已冻结 npm global prefix；新 shell 复核 entry/realpath/version 与 manifest 全同源 `0.14.20`。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回实现，重新 verify/build/pack。
- 全局安装后行为异常：以固定 `0.14.19` tarball 回滚并复核 identity 全回 `0.14.19`。
- 不得为让矩阵通过而伪造留痕/receipt、手改 SPEC_MERGED 或跳过零回归对照。

### 追溯

- 需求：reopen 后 test change set 提案级前滚需求「部署与非目标」。
- smoke：SMOKE-core-191。

## OpenLogos 0.14.21 guard 修复本机全局部署方案

### 部署目标与授权边界

把已入仓的 guard hook 三项修复冻结为唯一 `@miniidealab/openlogos@0.14.21` npm tarball，先在隔离 prefix 完成行为矩阵与回滚演练，再在用户明确授权后覆盖本机全局 `openlogos@0.14.20`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：三项缺陷存在于**已安装的 0.14.20 全局 CLI**——非根 cwd 会话 guard 静默 fail-open、存量项目（含 runlogos）硬闸缺失；不发布则修复永不生效、存量项目无法经 sync 补齐。

**本次为何必须走安装态**：hook 注册形态由 init/sync 写入项目 `.claude/settings.json`、guard-check 为随包 bin、sync 资产面依 asset-manifest 托管——三者全是安装态行为；「存量项目 sync 补齐」只有安装态能实测。

### 部署前置与冻结事实

1. guard 修复提案已归档（verify 2160/2160 PASS）；本提案 Delta 已 merge、代码切片与 UT/SMOKE runner 已实现并 verify PASS。
2. 冻结当前本机全局 `0.14.20`：`command -v openlogos`、realpath、npm prefix、package/plugin/asset manifest version/hash。
3. 固定回滚制品：`logos/resources/verify/deployment-artifacts/fix-reopen-test-change-set-forward-merge/miniidealab-openlogos-0.14.20.tgz`（SHA-256 `b252cec4465806a4555fa2cc2018fb908fc09f71ba9a198bbd9dd28fec01fcbf`，0.14.20 部署窗口冻结件）；回滚自检失败时不得覆盖全局。
4. 部署输入绑定可追溯 source commit。

### 0.14.21 版本与制品身份

实现阶段必须同步：CLI `package.json` 与 lockfile 根包版本；全部随包 plugin/资产模板 manifest 版本；package asset manifest 与携带版本的 schema/golden/runner 元数据；`openlogos --version` 编译输出与 tarball 包名版本；`LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.21`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.20`，并同步发布身份 tripwire 断言。禁止继续以 `0.14.20` 构建新字节。

### 构建与 Tarball 冻结

1. 仓库真实 CLI package 完整 test/build/package-assets 流程；真实 `npm pack`，记录 tarball 路径、字节数、清单与 SHA-256。
2. 从解包 tarball 核对 CLI entry、`0.14.21` version、随包 `claude-plugin-template/bin/guard-check` 新字节（含 Step 0 工作目录收敛）与 asset-manifest 的 guard-check 条目。
3. 任何重新 pack 产生新 candidate identity。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 `0.14.21` tarball，从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/asset hash 全部来自固定 tarball，无 workspace link |
| **guard 全链（核心验收）** | init 新项目：settings.json 两 hook 均 `$CLAUDE_PROJECT_DIR` 形态；launched 无提案 + 子目录 cwd + 变量在场 → Edit 拦截（exit 2 + reason）；有提案（guard 文件在场）→ 放行 |
| **fail-closed** | 变量缺失且 cwd 为项目子目录 → exit 2 + 诊断（不再静默放行）；变量指向不可进入目录 → exit 2 |
| **存量项目 sync 补齐实测** | 构造无 guard-check、settings 仅旧相对 SessionStart 的项目：`openlogos sync` 后 bin 落盘（与随包同字节）、PreToolUse 补齐新形态、旧条目迁移；重复 sync 幂等零变化 |
| **既有能力零回归** | merge 事务/前沿/change set 前滚（SMOKE-core-190/191 断言族抽样）保持通过 |
| rollback roundtrip | `0.14.20→0.14.21→0.14.20→0.14.21` 每阶段 identity 与行为对应固定制品，无混装 |

### 零回归对照（强制，不可省略）

guard 矩阵项必须在固定 `0.14.20` 上执行一次并记录：

| 矩阵项 | 在 0.14.20 上的预期表现 |
|---|---|
| 子目录 cwd + 变量缺失 + 无提案改码 | **静默放行（exit 0）**——fail-open 缺陷复现（缺陷本身） |
| 存量项目 sync | guard-check 不落盘、PreToolUse 不补齐（sync 资产面缺失复现） |

若 0.14.20 上也拦截/也补齐，说明矩阵空转，必须重写矩阵而非放行部署。

### 本机全局部署

隔离矩阵、零回归对照与 `0.14.20` 回滚演练全部 PASS，且用户明确授权后，把同一 SHA-256 的 `0.14.21` tarball 安装到已冻结 npm global prefix；新 shell 复核 entry/realpath/version 与 manifest 全同源 `0.14.21`。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回实现，重新 verify/build/pack。
- 全局安装后行为异常：以固定 `0.14.20` tarball 回滚并复核 identity 全回 `0.14.20`。
- 不得为让矩阵通过而伪造 settings.json/guard 产物或跳过零回归对照。

### 追溯

- 需求：OpenLogos 0.14.21 guard 修复候选发布需求。
- smoke：SMOKE-core-192。

## OpenLogos 0.14.22 guard 修复本机全局部署方案

### 部署目标与授权边界

把 guard-check 两处修复（管辖边界、阻断 stderr 可见性）冻结为唯一 `@miniidealab/openlogos@0.14.22` npm tarball，先在隔离 prefix 完成行为矩阵与回滚演练，再在用户明确授权后覆盖本机全局 `openlogos@0.14.21`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：两处缺陷存在于**已安装的 0.14.21 全局 CLI**——项目根之外路径被误拦截（如用户级 `~/.claude` 记忆文件写入）、拦截原因只写 stdout 导致 Claude Code 显示 "No stderr output"；不发布则修复永不生效，runlogos 只能长期依赖未提交的本地热修。

**本次为何必须走安装态**：guard-check 为随包 bin，经 init/sync 落盘到各项目 `.claude/openlogos/bin/`；「存量项目 sync 刷新字节」只有安装态能实测。

### 部署前置与冻结事实

1. 本提案 Delta 已 merge、代码切片与 UT/SMOKE runner 已实现并 verify PASS。
2. 冻结当前本机全局 `0.14.21`：`command -v openlogos`、realpath、npm prefix、package/plugin/asset manifest version/hash。
3. 固定回滚制品：`logos/resources/verify/deployment-artifacts/deploy-0-14-21-guard-hook-release/miniidealab-openlogos-0.14.21.tgz`（SHA-256 `ac173f5fddff6717bfaf15787ee7ebf9c5029837277e71c20c77370abf5c285f`，0.14.21 部署窗口冻结件）；回滚自检失败时不得覆盖全局。
4. 部署输入绑定可追溯 source commit。

### 0.14.22 版本与制品身份

实现阶段必须同步：CLI `package.json` 与 lockfile 根包版本；全部随包 plugin/资产模板 manifest 版本；package asset manifest 与携带版本的 schema/golden/runner 元数据；`openlogos --version` 编译输出与 tarball 包名版本；`LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.22`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.21`，并同步发布身份 tripwire 断言。禁止继续以 `0.14.21` 构建新字节。

### 构建与 Tarball 冻结

1. 仓库真实 CLI package 完整 test/build/package-assets 流程；真实 `npm pack`，记录 tarball 路径、字节数、清单与 SHA-256。
2. 从解包 tarball 核对 CLI entry、`0.14.22` version、随包 `claude-plugin-template/bin/guard-check` 新字节（含管辖边界判定与 block() stderr 输出）与 asset-manifest 的 guard-check 条目。
3. 任何重新 pack 产生新 candidate identity。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 `0.14.22` tarball，从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/asset hash 全部来自固定 tarball，无 workspace link |
| **管辖边界（核心验收①）** | launched 无提案项目：Edit/Write 项目根之外目标（`~/.claude/projects/**` 形态路径与另一临时仓库绝对路径）→ exit 0 放行；Bash 重定向项目外目标 → 放行 |
| **阻断 stderr 可见性（核心验收②）** | 同项目 Edit 项目内源码 → exit 2 且 **stderr 含「变更管理拦截」与 `openlogos change` 指引**、stdout `{"reason":…}` JSON 结构不变；Step 0 fail-closed 两形态（变量指向坏目录 / 变量缺失且 cwd 非根）→ exit 2 且 stderr 非空 |
| **项目内判定零回归** | 白名单路径放行、有提案放行、`git push` 等 BASH_SAFE_PATTERNS 放行——逐项与 0.14.21 一致 |
| rollback roundtrip | `0.14.21→0.14.22→0.14.21→0.14.22` 每阶段 identity 与行为对应固定制品，无混装 |

### 零回归对照（强制，不可省略）

guard 矩阵项必须在固定 `0.14.21` 上执行一次并记录：

| 矩阵项 | 在 0.14.21 上的预期表现 |
|---|---|
| 项目外路径 Edit/Write | **exit 2 误拦截**（缺陷①复现） |
| 项目内源码拦截 | exit 2 但 **stderr 为空**（缺陷②复现，Claude Code 侧即 "No stderr output"） |

若 0.14.21 上项目外也放行、或 stderr 也非空，说明矩阵空转，必须重写矩阵而非放行部署。

### 本机全局部署

隔离矩阵、零回归对照与 `0.14.21` 回滚演练全部 PASS，且用户明确授权后，把同一 SHA-256 的 `0.14.22` tarball 安装到已冻结 npm global prefix；新 shell 复核 entry/realpath/version 与 manifest 全同源 `0.14.22`。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回实现，重新 verify/build/pack。
- 全局安装后行为异常：以固定 `0.14.21` tarball 回滚并复核 identity 全回 `0.14.21`。
- 不得为让矩阵通过而伪造 guard 输出或跳过零回归对照。

### 追溯

- 需求：OpenLogos 0.14.22 guard 修复候选发布需求。
- smoke：SMOKE-core-193。

## OpenLogos 0.14.23 next 问即建本机全局部署方案

### 部署目标与授权边界

把 next 问即建修复（initial-plan 事务 ensure + `slice_transaction` 投影输出）冻结为唯一 `@miniidealab/openlogos@0.14.23` npm tarball，先在隔离 prefix 完成行为矩阵与回滚演练，再在用户明确授权后覆盖本机全局 `openlogos@0.14.22`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：死锁存在于**已安装的 0.14.22 全局 CLI**——其 `next` 在正常 ready-to-implement 路径不创建事务、不输出投影，runlogos 全自动流程每个新提案首达 plan-slices 必然 blocked、需人工代跑 slice-planner 绕过；不发布则修复永不生效。

**本次为何必须走安装态**：消费方 driver 调用的是全局安装的 `openlogos next`；「投影随 next 输出到位」只有安装态能实测。

### 部署前置与冻结事实

1. 本提案 Delta 已 merge、代码切片与 UT/SMOKE runner 已实现并 verify PASS。
2. 冻结当前本机全局 `0.14.22`：`command -v openlogos`、realpath、npm prefix、package/plugin/asset manifest version/hash。
3. 固定回滚制品：`logos/resources/verify/deployment-artifacts/fix-guard-check-external-path-and-stderr/miniidealab-openlogos-0.14.22.tgz`（SHA-256 `0bdcefb37a0743575d44c7645169c0c668bbcaaa22e206e7e209325f8a283ac1`，0.14.22 部署窗口冻结件）；回滚自检失败时不得覆盖全局。
4. 部署输入绑定可追溯 source commit。

### 0.14.23 版本与制品身份

实现阶段必须同步：CLI `package.json` 与 lockfile 根包版本；全部随包 plugin/资产模板 manifest 版本；package asset manifest 与携带版本的 schema/golden/runner 元数据；`openlogos --version` 编译输出与 tarball 包名版本；`LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.23`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.22`，并同步发布身份 tripwire 断言。禁止继续以 `0.14.22` 构建新字节。

### 构建与 Tarball 冻结

1. 仓库真实 CLI package 完整 test/build/package-assets 流程；真实 `npm pack`，记录 tarball 路径、字节数、清单与 SHA-256。
2. 从解包 tarball 核对 CLI entry、`0.14.23` version 与 asset-manifest 一致性。
3. 任何重新 pack 产生新 candidate identity。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 `0.14.23` tarball，从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/asset hash 全部来自固定 tarball，无 workspace link |
| **next 问即建（核心验收①）** | 安装态构造 ready-to-implement 提案（spec-complete、`[code]` 标题在场切片未填）→ `next --format json` 携带 `slice_transaction` 投影（`origin=initial-plan`、`phase=collecting`、`content_slots.required=2`）且 `TEST_SLICE_TRANSACTION.json` 落盘 |
| **幂等与续用（核心验收②）** | 重跑 `next` 投影 `transaction_id` 不变；`submit-content` 续用同一事务不重建 |
| **非触发场景零回归** | 非 ready-to-implement 前沿（如 delta-writing）`next` 不创建事务、不输出该字段 |
| rollback roundtrip | `0.14.22→0.14.23→0.14.22→0.14.23` 每阶段 identity 与行为对应固定制品，无混装 |

### 零回归对照（强制，不可省略）

next ensure 矩阵项必须在固定 `0.14.22` 上执行一次并记录：

| 矩阵项 | 在 0.14.22 上的预期表现 |
|---|---|
| ready-to-implement 场景 `next --format json` | 输出**不含 `slice_transaction` 字段**且 `TEST_SLICE_TRANSACTION.json` **不落盘**（缺陷复现） |

若 0.14.22 上也有投影或事务文件也落盘，说明矩阵空转，必须重写矩阵而非放行部署。

### 本机全局部署

隔离矩阵、零回归对照与 `0.14.22` 回滚演练全部 PASS，且用户明确授权后，把同一 SHA-256 的 `0.14.23` tarball 安装到已冻结 npm global prefix；新 shell 复核 entry/realpath/version 与 manifest 全同源 `0.14.23`。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回实现，重新 verify/build/pack。
- 全局安装后行为异常：以固定 `0.14.22` tarball 回滚并复核 identity 全回 `0.14.22`。
- 不得为让矩阵通过而伪造 next 输出或跳过零回归对照。

### 追溯

- 需求：OpenLogos 0.14.23 候选发布需求。
- smoke：SMOKE-core-194。

## OpenLogos 0.14.24 guard Bash 管辖判定本机全局部署方案

### 部署目标与授权边界

把 guard-check Bash 写命令路径提取与逐路径管辖判定修复冻结为唯一 `@miniidealab/openlogos@0.14.24` npm tarball，先在隔离 prefix 完成行为矩阵与回滚演练，再在用户明确授权后覆盖本机全局 `openlogos@0.14.23`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：误拦存在于**已安装的 0.14.23 CLI**——guard-check 是随 `openlogos sync` 分发到各项目的托管资产，Bash 分支对 `rm`/`cp`/`mv`/`mkdir` 类命令从不提取路径实参、无条件拦截；不发布不部署则存量项目（含 runlogos）在无提案期继续误拦项目外写入（session scratchpad、用户级文件）。

**本次为何必须走安装态**：各项目消费的是 sync 部署的 `.claude/openlogos/bin/guard-check` 随包字节；「新判定逻辑随 sync 到位」只有安装态能实测。

### 部署前置与冻结事实

1. 本提案 Delta 已 merge、代码切片与 UT/SMOKE runner 已实现并 verify PASS。
2. 冻结当前本机全局 `0.14.23`：`command -v openlogos`、realpath、npm prefix、package/plugin/asset manifest version/hash。
3. 固定回滚制品：`logos/resources/verify/deployment-artifacts/fix-next-ensure-initial-plan-slice-transaction/miniidealab-openlogos-0.14.23.tgz`（SHA-256 `de042d28db4e143a0da0e1e4dc63a9169557ac9cc4dde4ead8e8164ccf507a5b`，0.14.23 部署窗口冻结件）；回滚自检失败时不得覆盖全局。
4. 部署输入绑定可追溯 source commit。

### 0.14.24 版本与制品身份

实现阶段必须同步：CLI `package.json` 与 lockfile 根包版本；全部随包 plugin/资产模板 manifest 版本；package asset manifest 与携带版本的 schema/golden/runner 元数据；`openlogos --version` 编译输出与 tarball 包名版本；`LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.24`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.23`，并同步发布身份 tripwire 断言。禁止继续以 `0.14.23` 构建新字节。

### 构建与 Tarball 冻结

1. 仓库真实 CLI package 完整 test/build/package-assets 流程；真实 `npm pack`，记录 tarball 路径、字节数、清单与 SHA-256。
2. 从解包 tarball 核对 CLI entry、`0.14.24` version 与 asset-manifest 一致性（含 guard-check 新字节的 manifest 条目）。
3. 任何重新 pack 产生新 candidate identity。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 `0.14.24` tarball，从新 shell/绝对入口执行：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/asset hash 全部来自固定 tarball，无 workspace link |
| **项目外放行（核心验收①）** | 隔离 prefix init 新项目 → launched 无提案，以 stdin JSON + env 驱动随包 guard-check：`rm -rf <项目外路径>`（session scratchpad 形态）、`cp <项目外→项目外>`、`mkdir <项目外>` → 一律 exit 0 放行 |
| **项目内拦截零回归（核心验收②）** | `rm <项目内源码>`、混合形态 `cp <项目外> <项目内非白名单>` → exit 2 且 stderr 含变更管理指引、stdout `{"reason":…}` JSON 结构不变；白名单路径目标放行；`git push` 等安全白名单先判放行；`>`/`>>` 重定向判定不变 |
| **解析不出保守臂（核心验收③）** | 变量展开（`$VAR`）、命令替换（`$(…)`）、管道复合形态命中写模式 → exit 2 维持现行拦截，不放宽 |
| rollback roundtrip | `0.14.23→0.14.24→0.14.23→0.14.24` 每阶段 identity 与行为对应固定制品，无混装 |

### 零回归对照（强制，不可省略）

Bash 管辖判定矩阵项必须在固定 `0.14.23` 上执行一次并记录：

| 矩阵项 | 在 0.14.23 上的预期表现 |
|---|---|
| 全外路径 `rm -rf <项目外>` / `cp <外→外>` | **exit 2 误拦截**（缺陷复现） |
| 项目内非白名单拦截与安全白名单放行 | 与 0.14.24 一致（安全面本就不变） |

若 0.14.23 上全外路径写命令也放行，说明矩阵空转，必须重写矩阵而非放行部署。

### 本机全局部署

隔离矩阵、零回归对照与 `0.14.23` 回滚演练全部 PASS，且用户明确授权后，把同一 SHA-256 的 `0.14.24` tarball 安装到已冻结 npm global prefix；新 shell 复核 entry/realpath/version 与 manifest 全同源 `0.14.24`，并确认回滚预案（0.14.23 tarball，sha256 `de042d28…07a5b`）就位。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回实现，重新 verify/build/pack。
- 全局安装后行为异常（误拦复发或安全面放宽）：以固定 `0.14.23` tarball 回滚并复核 identity 全回 `0.14.23`。
- 不得为让矩阵通过而伪造 guard 输出或跳过零回归对照。

### 追溯

- 需求：OpenLogos 0.14.24 候选发布需求。
- smoke：SMOKE-core-195。

## OpenLogos 0.14.25 生命周期 fail-closed 本机全局部署方案

### 部署目标与授权边界

把生命周期命令 fail-closed 收口（`openlogos smoke` 前置校验、`openlogos archive` 链条校验）与 `state_inconsistency` 只读对账投影冻结为唯一 `@miniidealab/openlogos@0.14.25` npm tarball，先在隔离 prefix 完成行为矩阵与回滚演练，再在用户明确授权后覆盖本机全局 `openlogos@0.14.24`。部署完成后仍需独立 smoke 授权。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

**本次为何必须部署**：三处缺陷都在**已安装的 CLI 行为**里——本机全局 0.14.24 的 `smoke` 仍会在 deploy 门未过时执行并写 `SMOKE_PASS`、`archive` 仍会归档缺口提案、`status`/`next` 仍在矛盾状态下沉默停滞。不发布不部署，本机所有项目继续带着漏标缺口运行（20260907 事故正是如此发生）。

**本次为何必须走安装态**：验收对象是 `openlogos smoke` / `archive` / `status` / `next` 四个命令的**安装态行为**与其磁盘副作用（marker 是否产生、目录是否移动、guard 是否删除），只有从全局绝对入口驱动真实命令才能取证；库级函数直调不构成闭环证据。

### 部署前置与冻结事实

1. 本提案 Delta 已 merge、代码切片与 UT/SMOKE runner 已实现并 `openlogos verify` PASS。
2. 冻结当前本机全局 `0.14.24`：`command -v openlogos`、realpath、npm prefix、package/plugin/asset manifest version/hash。
3. 固定回滚制品：`logos/resources/verify/deployment-artifacts/fix-guard-check-bash-write-target-jurisdiction/miniidealab-openlogos-0.14.24.tgz`（0.14.24 部署窗口冻结件，部署报告中留痕其 SHA-256）；回滚自检失败时不得覆盖全局。
4. 部署输入绑定可追溯 source commit。

### 0.14.25 版本与制品身份

实现阶段必须同步：CLI `package.json` 与 lockfile 根包版本；全部随包 plugin/资产模板 manifest 版本；package asset manifest 与携带版本的 schema/golden/runner 元数据；`openlogos --version` 编译输出与 tarball 包名版本；`LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.14.25`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.14.24`，并同步发布身份 tripwire 断言（UT-S19-45）。禁止继续以 `0.14.24` 构建新字节。

### 构建与 Tarball 冻结

1. 仓库真实 CLI package 完整 test/build/package-assets 流程；真实 `npm pack`，记录 tarball 路径、字节数、清单与 SHA-256。
2. 从解包 tarball 核对 CLI entry、`0.14.25` version 与 asset-manifest 一致性。
3. 任何重新 pack 产生新 candidate identity。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 `0.14.25` tarball，从新 shell/绝对入口执行；全部提案态在一次性临时项目内构造，**不得触碰本仓或用户其它项目的活跃提案、guard 与 marker**：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/asset hash 全部来自固定 tarball，无 workspace link |
| **smoke fail-closed（核心验收①）** | 需部署需 smoke 提案缺 `DEPLOY_DONE` → `openlogos smoke` 非零退出、`SMOKE_DEPLOY_NOT_DONE`、提示含 `openlogos deploy-done`，且 `smoke.command` 未执行、`SMOKE_PASS`/`SMOKE_FAIL`/`smoke-report.md` 均未产生、`smoke-results.jsonl` 行数未变；`[deploy]` 未全勾 → `SMOKE_DEPLOY_TASKS_INCOMPLETE` |
| **archive fail-closed（核心验收②）** | 缺 `VERIFY_PASS` → `ARCHIVE_VERIFY_NOT_PASSED`；需部署缺 `DEPLOY_DONE`（即使 `SMOKE_PASS` 在场）→ `ARCHIVE_DEPLOY_NOT_DONE`；需 smoke 缺 `SMOKE_PASS` → `ARCHIVE_SMOKE_NOT_PASSED`；三者均**不移动提案目录、不删除 guard** |
| **对账投影（核心验收③）** | 孤儿状态（`SMOKE_PASS` 在场、`DEPLOY_DONE` 缺失、`[deploy]` 全勾）→ `status --format json` 的 `active_change.state_inconsistency` 三字段齐备且 `evidence` 顺序稳定；`next` 人读引导含 `openlogos deploy-done` |
| **补标后放行（核心验收④）** | 执行 `openlogos deploy-done` 后重跑：smoke 进入正常执行路径、archive 链条通过并成功归档、投影字段消失 |
| **零回归** | 无需部署提案 `VERIFY_PASS` 后 archive 照常成功；一致状态下 `status`/`next` 输出无 `state_inconsistency` 键；smoke 前置满足时 gate/覆盖/sandbox 判定与 0.14.24 逐项一致 |
| rollback roundtrip | `0.14.24→0.14.25→0.14.24→0.14.25` 每阶段 identity 与行为对应固定制品，无混装 |

### 零回归对照（强制，不可省略）

fail-closed 与投影矩阵项必须在固定 `0.14.24` 上执行一次并记录：

| 矩阵项 | 在 0.14.24 上的预期表现 |
|---|---|
| 缺 `DEPLOY_DONE` 时 `openlogos smoke` | **照常执行并写入 `SMOKE_PASS`**（缺陷复现） |
| 缺 `DEPLOY_DONE`（或缺 `VERIFY_PASS`）时 `openlogos archive` | **照常成功归档**（缺陷复现） |
| 孤儿状态下 `status --format json` | **无 `state_inconsistency` 字段**（缺陷复现） |
| 前置满足时 smoke gate/覆盖判定、无需部署提案 archive | 与 0.14.25 一致（行为面本就不变） |

若 0.14.24 上缺标场景也被拒绝、或已输出投影字段，说明矩阵空转，必须重写矩阵而非放行部署。

### 本机全局部署

隔离矩阵、零回归对照与 `0.14.24` 回滚演练全部 PASS，且用户明确授权后，把同一 SHA-256 的 `0.14.25` tarball 安装到已冻结 npm global prefix；新 shell 复核 entry/realpath/version 与 manifest 全同源 `0.14.25`，并确认回滚预案（0.14.24 tarball 及其 SHA-256 留痕）就位。

### 失败处置与回滚边界

- 隔离矩阵失败：停止部署，回实现，重新 verify/build/pack。
- 全局安装后行为异常（fail-closed 误伤——前置满足却被拒绝；或投影漂移——一致状态仍输出字段；或缺陷未修复）：以固定 `0.14.24` tarball 回滚并复核 identity 全回 `0.14.24`。
- 不得为让矩阵通过而伪造 marker、手写 `DEPLOY_DONE` 或跳过零回归对照。
- 部署失败时不得写入 `DEPLOY_DONE`；必须输出失败点与回滚建议。部署成功后由 `openlogos deploy-done` 受控落标（S21）。

### 追溯

- 需求：OpenLogos 0.14.25 候选发布需求。
- 功能规格：§2.67.5。
- 场景：S19 OpenLogos 0.14.25 生命周期 fail-closed 候选发布时序。
- 测试：UT-S19-45；smoke：SMOKE-core-196。

## OpenLogos 0.15.0 打包方案（隔离验证，不做本机全局安装）

### 部署目标与授权边界

把 OpenLogos Lite 减法的六刀成果冻结为唯一 `@miniidealab/openlogos@0.15.0` tarball，并在一次性隔离 npm prefix 中证明其安装态身份与破坏性契约行为。

**本方案与既往发布的关键差异**：**不执行本机全局安装**。本机全局保持 `0.14.25`。

依据减法方案 §13 保险条款：若阶段 1 就全局装 0.15.0，runlogos 会立刻找不到已删除的命令面而全面失效，届时同时面对两个坏掉的项目、无法二分定位。保持全局 0.14.25 直到 runlogos 侧改造完成、两侧都绿，再单独授权全局切换。

本方案不包含 npm publish、dist-tag、Git tag、GitHub Release、官网/Cloudflare 部署或 git push。

### 部署前置与冻结事实

1. 本提案 Delta 已 merge、代码切片与 UT/ST/SMOKE runner 已实现并 `openlogos verify` PASS。
2. 冻结当前本机全局 `0.14.25`：`command -v openlogos`、realpath、npm prefix、package/plugin/asset manifest version 与 hash。**该冻结事实在部署前后各取证一次，必须一致**。
3. 固定回滚基线：本机全局本就未被改动，回滚成本为零；隔离 prefix 为 `mktemp -d` 一次性目录，用后即弃。
4. 部署输入绑定可追溯 source commit。

### 0.15.0 版本与制品身份

实现阶段必须同步：CLI `package.json` 与 lockfile 根包版本；全部随包 plugin/资产模板 manifest 版本；package asset manifest 与携带版本的 schema/golden/runner 元数据。任一处残留 `0.14.25` 即判失败（UT-S19-46）。

### 构建与 Tarball 冻结

1. 仓库真实 CLI package 完整 test/build/package-assets 流程；真实 `npm pack`，记录 tarball 路径、字节数、清单与 SHA-256。
2. 从解包 tarball 核对 CLI entry、`0.15.0` version 与 asset-manifest 一致性。
3. 任何重新 pack 产生新 candidate identity。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 `0.15.0` tarball，从新 shell / 绝对入口执行；全部提案态在一次性临时项目内构造，**不得触碰本仓或用户其它项目的活跃提案、guard 与 marker**：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/asset hash 全部来自固定 tarball，无 workspace link |
| **破坏性命令面（核心验收①）** | `merge transaction status` / `merge-apply` / 切片事务命令一律非零退出——0.15.0 不做兼容层 |
| **直接合并（核心验收②）** | 临时项目内 `merge <slug>` 一次调用完成多目标合并并写 `SPEC_MERGED`，无任何事务中间态文件 |
| **判定层收敛（核心验收③）** | `change-lint` 输出恰 9 项检查（L0～L8）；`verify` 报告不含 Layer1/Layer3 段 |
| **新命令可用（核心验收④）** | `slice plan --file` 与 `lint-specs` 均可执行并给出预期输出 |
| **全局零触碰（核心验收⑤）** | 部署前后 `command -v openlogos` 指向同一路径且 version 均为 `0.14.25`；全局 prefix 下无 0.15.0 制品 |

### 回滚预案

隔离 prefix 为一次性目录，删除即回滚；本机全局未被改动，无需任何恢复动作。若 pack 或隔离矩阵失败，删除临时目录后按失败项修复重跑，**不得以「先装上再说」绕过**。

### 后续（本提案不含，需独立授权）

runlogos 侧改造完成、两侧测试皆绿后，再单独提案执行本机全局 `0.15.0` 安装与端到端连通验证（减法方案 §13 阶段 3～4）。

## 发布前检查通则：环境事实不入 verify 期断言

本节是**跨版本恒生效**的发布前检查条目，登记于此以免每次发布重新推导（架构 §四十九、§五十一）。

### 为什么它必须写进部署方案

升版是本方案的规定动作（各版本条目的第 1 条恒为「版本号：`cli/package.json` `version` patch +1」），而 flow 门序恒为 `verify → deploy → smoke`。两者叠加即得：**verify 恒早于升版**，因此任何在 verify 期求值、又把包版本号写成字面量的断言，其期望值必然是上一个版本，下一次发布后必红。0.15.3 的实证：`UT-S34-09` 的 golden 快照钉死 `"version":"0.15.2"`，升版提交落地后仓库 `npm test` 即红，而该红版本已经全局安装。

### 恒生效检查项（每次发布前逐条核对）

1. **禁止字面量钉死环境事实**：包版本号、绝对路径、主机名、墙上时钟、本机全局安装现值，一律不得作为 verify 期断言的期望值；需要校验时用**运行时读取 + 关系断言**（如 tarball 版本 == `package.json` 版本、执行前后逐字一致）。
2. **契约字段例外且必须钉死**：`data.contract.version` 与 `spec/schema/*.schema.json` 的内嵌契约版本由被测代码决定，是对外承诺，继续逐字节守死——判别式为「该值变化时是代码变了还是环境变了」。
3. **守卫元测试必须绿**：`UT-S19-47` / `UT-S19-48` 按**字段语义**判定——包版本承载位（envelope 顶层 `version`、`--version` 输出、tarball 版本）出现**任意** `x.y.z` 形态字面量即失败，契约版本位（`data.contract.version`、随包 schema 内嵌版本）必须保持固定字面量断言，叙述文本不参与判定。**判据不得写成「等于当前包版本」的字符串比较**：升版在 verify 之后，故障快照钉的是上一个版本，那样的守卫恰好在唯一该拦的输入上放行（0.15.3 实证：当前值 `0.15.3`、故障快照 `0.15.2`、命中为空）。
4. **升版走确定性动作，派生值由生成器重算**：版本号必须经升版脚本一次写全 8 处身份载体与候选/回滚常量，并由既有生成器**重算 `cli/asset-manifest.json`**（功能规格 §2.81）。**禁止手改 `asset-manifest.json`**——它的 `payloadHash` 是对含 `version` 的整个 payload 求值，手改 `version` 而不重算即制造中间态（0.15.4 实证：12 个文件 72 条 `asset manifest payload hash 不匹配`）。
5. **manifest 自洽守卫必须绿**：`UT-S19-49` 断言 `cli/asset-manifest.json` 的 `payloadHash` 等于其 payload 现算值。该守卫的价值在**诊断形态**——一条点名字段的失败，取代下游 sync 路径的连锁红。
6. **升版后复跑**：`cd cli && npm test` 必须在**升版之后**再跑一次并为绿——这是对上述各条的实测兑现，不能以 verify 期的历史 PASS 代替。

### 失败处置

任一条不满足即判发布前检查失败：不得打包、不得安装、不得写 `DEPLOY_DONE`。修法一律是「让断言不依赖环境事实」「让派生值由生成器产出」，**禁止**以「更新快照」或「手改 manifest」了事——那正是同形态缺陷反复复发的原因。

## OpenLogos 0.15.4 发布方案（修复发布态红测与减法收尾，本地全局）

### 部署目标与授权边界

把「verify 期不再依赖部署期事实」的修复与减法收尾成果送进**安装态**。当前全局安装的 0.15.3 是一个仓库 `npm test` 为红的版本——仅修仓库不发版，用户手上的 CLI 仍是坏的。

本方案为**本地全局安装**（`npm i -g <tarball>`），不含 `npm publish`、dist-tag、Git tag、GitHub Release、官网部署或 `git push`。

### 部署前置与冻结事实

1. 本提案 delta 已 merge、`[code]` 切片实现完成、`openlogos verify` PASS。
2. 冻结当前本机全局 `0.15.3`：`command -v openlogos`、realpath、npm prefix、`--version`。
3. 固定回滚基线：保留 0.15.3 tarball 与全局回滚点于 `cli/rollback/`，`LOCAL_RELEASE_ROLLBACK_VERSION=0.15.3`。

### 0.15.4 版本与制品身份

实现阶段必须同步：CLI `package.json` 与 lockfile 根包版本；`cli/asset-manifest.json`；全部随包 plugin manifest（`plugin/`、`plugin-codex/`、`plugin-qoder/`、`plugin-workbuddy/`、`plugin-zcode/`）；`cli/src/lib/local-release-candidate.ts` 的 `LOCAL_RELEASE_CANDIDATE_VERSION` 提升为 `0.15.4`、`LOCAL_RELEASE_ROLLBACK_VERSION` 置为 `0.15.3`。任一处残留 `0.15.3` 即判失败（`UT-S19-46`）。

### 构建与 Tarball 冻结

1. 仓库真实 CLI package 完整 test/build 流程；**升版后复跑 `npm test` 必须为绿**（发布前检查通则第 4 条）。
2. 真实 `npm pack`，记录 tarball 路径、字节数与 SHA-256；从解包 tarball 核对 CLI entry、`0.15.4` version 与 asset-manifest 一致性。
3. 任何重新 pack 产生新 candidate identity。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 tarball，从新 shell / 绝对入口执行；全部提案态在一次性临时项目内构造，**不得触碰本机全局 prefix 与本仓活跃提案**：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/asset hash 全部来自固定 tarball，无 workspace link |
| 发布身份与版本无关性 | 发布身份校验通过；校验逻辑**不得钉死包版本等环境事实**（三处版本走运行时读取 + 关系断言），但**允许且要求**独立固定的契约版本期望值（`data.contract.version` = `1.0.0`）——两类边界均由 `SMOKE-core-206` 自证 |
| `RENAMED` op 可用 | 含 `RENAMED` 块的 delta 能被 `change-lint` 接纳并由 `merge` 正确应用（含 H1 更名） |
| 悬空引用已摘除 | `spec/flow/launched.yaml` 的 `generate-merge-prompt` 不再引用 `MERGE_TRANSACTION.json`；`check-ui-hash-match` 命令已下线 |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径且 version 逐字一致 |

### 本机全局部署

矩阵与回滚预案就位后，覆盖安装 0.15.4 tarball 到本机全局 prefix，新 shell 复核 identity 全同源 0.15.4（entry realpath / `--version` / package.json / asset-manifest）。

### 失败处置与回滚边界

- 发布前检查、构建、隔离矩阵任一失败 → 不安装、不写 `DEPLOY_DONE`，输出失败点与回滚建议。
- 已全局安装后发现问题 → 以 `cli/rollback/` 的 0.15.3 制品回装，无数据迁移、无状态文件需清理。

### 追溯

- 架构：§四十九（环境事实不入 verify 期断言）、§五十（delta `RENAMED` op）。
- 测试：`UT-S19-46`、`UT-S19-47`、`UT-S34-09`、`UT-S34-29`；安装态 smoke：`SMOKE-core-206`。

## OpenLogos 0.15.5 发布方案（标题保真与升版确定性，本地全局）

### 部署目标与授权边界

把合并引擎的**标题保真**修复送进安装态。缺陷只在安装态发作：宿主（本仓 dogfood 与 RunLogos）执行 merge 用的是全局安装的 CLI，仓库改完不发版，后续每一个含行内代码标题的 `ADDED` 块仍会被静默吞字。

本方案为**本地全局安装**（`npm i -g <tarball>`），不含 `npm publish`、dist-tag、Git tag、GitHub Release 或 `git push`——版本尚未稳定，不做公网发布。

### 部署前置与冻结事实

1. 本提案 delta 已 merge、`[code]` 切片实现完成、`openlogos verify` PASS。
2. 冻结当前本机全局 `0.15.4`：`command -v openlogos`、realpath、npm prefix、`--version`。
3. 固定回滚基线：保留 0.15.4 tarball 与全局回滚点于 `cli/rollback/`，`LOCAL_RELEASE_ROLLBACK_VERSION=0.15.4`。

### 0.15.5 版本与制品身份

**经升版脚本一次完成**（通则第 4 条）：`cli/package.json` 与 lockfile 根包、`cli/asset-manifest.json`（由生成器重算）、全部随包 plugin manifest（`plugin/`、`plugin-codex/`、`plugin-qoder/`、`plugin-workbuddy/`、`plugin-zcode/`）、`cli/src/lib/local-release-candidate.ts` 的 `LOCAL_RELEASE_CANDIDATE_VERSION=0.15.5` / `LOCAL_RELEASE_ROLLBACK_VERSION=0.15.4`。任一处残留 `0.15.4` 即判失败（`UT-S19-46`）；manifest 自洽由 `UT-S19-49` 守。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm test` 必须为绿（通则第 6 条）；`npm run build` 通过。
2. 真实 `npm pack`，记录 tarball 路径、字节数与 SHA-256；从解包 tarball 核对 CLI entry、`0.15.5` version 与 asset-manifest 一致性。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 tarball，从新 shell / 绝对入口执行；全部提案态在一次性临时项目内构造，**不得触碰本机全局 prefix 与本仓活跃提案**：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package/asset hash 全部来自固定 tarball，无 workspace link |
| **标题保真（核心验收）** | 含行内代码的 `ADDED` 块（如 ``## ADDED — 3.9 `x_field` 投影``）经 merge 后，落盘标题**逐字保留反引号与字段名**；复验对「写下的 != 落盘的」报错 |
| manifest 自洽 | 安装态 `asset-manifest.json` 的 `payloadHash` == payload 现算值 |
| `RENAMED` 仍可用 | 含 `RENAMED` 块的 delta 正常应用（含 H1 更名），零回归 |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径且 version 逐字一致 |

### 本机全局部署

矩阵与回滚预案就位后，覆盖安装 0.15.5 tarball 到本机全局 prefix，新 shell 复核 identity 全同源 0.15.5（entry realpath / `--version` / package.json / asset-manifest）。

### 失败处置与回滚边界

- 发布前检查、构建、隔离矩阵任一失败 → 不安装、不写 `DEPLOY_DONE`，输出失败点与回滚建议。
- 已全局安装后发现问题 → 以 `cli/rollback/` 的 0.15.4 制品回装，无数据迁移、无状态文件需清理。

### 追溯

- 架构：§五十一（规范化形式不得充当产出内容）、§四十九（环境事实不入 verify 期断言）。
- 功能规格：§2.80（ADDED 标题保真）、§2.81（升版确定性动作）。
- 测试：`UT-S09-349`、`UT-S09-350`、`UT-S19-49`、`UT-S19-50`；安装态 smoke：`SMOKE-core-207`。

## OpenLogos 0.15.15 发布方案（guard 资料目录与基线 staging 默认豁免，本地全局）

### 部署目标与授权边界

把 guard 的两条内置默认豁免（`logos/resources/reference/**` 与 `logos/resources/verify/baseline-seed-runs/<run_id>/staging/**`，根规范 `spec/pretooluse-guard.md` §资料目录与基线 staging 默认路径豁免）送进本机安装态。guard 是随安装包与 sync 分发的托管资产：仓内源码修好而全局 CLI 与项目托管副本不更新，用户现场的误拦截照旧。

授权来源：用户在本提案中明确要求「生成新版本并且部署本机全局」（proposal 决策 C02）。本方案为**本地全局安装**（`npm install -g <tarball>`），**不含** `npm publish`、dist-tag、Git tag、GitHub Release、官网部署或 `git push`；不批量修改用户其他仓库，本仓托管 guard 通过新全局 CLI 的既有 `openlogos sync` 更新。merge、verify、部署执行、smoke、archive 仍按项目执行门。

### 部署前置与冻结事实

1. 本提案 delta 已 merge、`[code]` 切片实现完成、`openlogos verify` PASS。
2. **版本事实复核**：读取 `cli/package.json` 当前版本；计划时为 `0.15.14`，候选为其下一 patch `0.15.15`。若实施前已被其它提案升版，则候选改为「当时版本的下一 patch」、回滚版本改为「当时版本」，并在部署记录中写明实际值——本节版本号为计划值，不是钉死值。
3. 冻结当前本机全局：`command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`；实际 prefix 与入口在部署前读取，不在测试或脚本中硬编码主机路径。
4. 固定回滚制品：当前全局版本（预期 `0.15.14`）的可回装 tarball 保存于 `cli/rollback/`，记录其 SHA-256。

### 0.15.15 版本与制品身份

**经升版脚本 `cli/scripts/bump-version.mjs` 一次完成**（通则第 4 条）：`cli/package.json` 与 lockfile 根包、全部随包 plugin manifest（`plugin/`、`plugin-codex/`、`plugin-qoder/`、`plugin-workbuddy/`、`plugin-zcode/`）、`cli/src/lib/local-release-candidate.ts` 的 `LOCAL_RELEASE_CANDIDATE_VERSION` / `LOCAL_RELEASE_ROLLBACK_VERSION`，并由既有生成器重算 `cli/asset-manifest.json`（含 `plugin/bin/guard-check` 新 hash）。**禁止手改** `asset-manifest.json` 与派生 hash。任一身份载体残留旧版本即判失败（`UT-S19-46`）；manifest 自洽由 `UT-S19-49` 守。补充本次发布记录（CHANGELOG / 发布说明既有位置）。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm test` 必须为绿（通则第 6 条），含 UT-S09-365～372、ST-S09-147～148；`npm run build` 通过。
2. 真实 `npm pack`，记录 tarball 路径、字节数与 SHA-256；解包核对 CLI entry、`--version`、asset-manifest 自洽，以及随包 `claude-plugin-template/bin/guard-check` 与仓内 `plugin/bin/guard-check` 逐字节一致。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 tarball，从新 shell / 绝对入口执行；全部项目态在一次性临时项目内构造，**不得触碰本机全局 prefix、本仓活跃提案与用户其他仓库**：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| 新建项目分发 | 候选 CLI `openlogos init` 产出的托管 `guard-check` 与随包 guard 逐字节一致 |
| 存量项目分发 | 预置旧版托管 guard 的临时项目执行候选 `openlogos sync` 后，托管 guard 更新为随包字节 |
| 放行矩阵 | launched 无提案：reference 根与多级文件、单层 run_id 的 staging 及嵌套文件（Edit/Write 与 `mkdir`/`touch`/简单重定向）→ exit 0 |
| 阻断矩阵 | 近似名称、缺 run_id / 多层伪 run、run 根 `run.json` / `commit-journal.json` / `resolved/` / `backup/`、`verify/` 其它文件、正式规格与源码、Bash 混合目标 → exit 2 |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径且 version 逐字一致 |
| 回滚演练 | 在隔离 prefix 以 `cli/rollback/` 旧制品回装，`--version` 回到旧版本，旧托管 guard 可由旧版 sync 恢复 |

### 本机全局部署

矩阵与回滚演练通过后，以**同一** tarball 执行 `npm install -g <tarball>` 覆盖本机全局；新 shell 复核 identity 全同源候选版本（entry realpath / `--version` / package.json / asset-manifest）。随后在本仓以新全局 CLI 执行 `openlogos sync`，核对本仓 `.claude/openlogos/bin/guard-check` 与随包 guard 逐字节一致。记录部署身份（版本、tarball SHA-256、入口 realpath）与回滚入口（`cli/rollback/` 制品路径与 SHA-256），再按流程写 `DEPLOY_DONE` 并进入 smoke（SMOKE-core-209、SMOKE-core-210）。

### 失败处置与回滚边界

- 发布前检查、构建、隔离矩阵或回滚演练任一失败 → 不安装全局、不写 `DEPLOY_DONE`，输出失败点与修复建议；删除隔离 prefix 即回滚隔离环境。
- 已全局安装后发现问题 → 以 `cli/rollback/` 的旧制品 `npm install -g` 回装；若本仓已 sync 新资产，用旧版本既有 `openlogos sync` 恢复托管副本。无数据迁移、无其它状态文件需清理。
- 不以手改本仓托管 guard 或资产 manifest 作为修复或回滚手段。

### 追溯

- 根规范：`spec/pretooluse-guard.md` §文件路径白名单（Edit/Write 工具）、§资料目录与基线 staging 默认路径豁免。
- 场景：S09「无活跃提案时资料目录与基线 staging 的 guard 放行时序」；S08「sync 托管 guard 资产补齐时序」。
- 测试：UT-S09-365～UT-S09-372、ST-S09-147～ST-S09-148、`UT-S19-46`、`UT-S19-49`；安装态 smoke：SMOKE-core-209、SMOKE-core-210。
- 通则：本文件「发布前检查通则：环境事实不入 verify 期断言」。

## OpenLogos 0.15.16 发布方案（后态测试 ID 重复判据同源前移，本地全局）

### 部署目标与授权边界

把 `change-lint` L4 新判据 `delta_test_id_duplicate`（功能规格 §2.85：lint 侧对触及的 test 目标集合以同一合成器求后态、调用同一 `buildTestChangeSet`，后态 `test-change-set-duplicate-id` 结论即违规）及其写作规范（根规范 `spec/change-management.md` `deltas/ 目录`、`skills/change-writer/SKILL.md` 守恒写作规范「整节」边界）送进本机安装态。判据只在安装态对宿主生效：仓内源码修好而全局 CLI 不更新，RunLogos 驱动的宿主项目仍会在合成期硬停于 `test-change-set-duplicate-id`（缺陷报告 `logos/resources/reference/BUGREPORT-merge-modified-sibling-section-collision-untriaged.md`，audit run `drv-muqfnr6p-fola`）。

授权来源：用户在本提案中明确要求「生成新版本并部署到本机全局」。本方案为**本地全局安装**（`npm install -g <tarball>`），**不含** `npm publish`、dist-tag、Git tag、GitHub Release、官网部署或 `git push`；不批量修改用户其他仓库，本仓托管 Skill 副本通过新全局 CLI 的既有 `openlogos sync` 更新。merge、verify、部署执行、smoke、archive 仍按项目执行门。

### 部署前置与冻结事实

1. 来源提案 lint-modified-sibling-section-collision 已归档（规格 §2.85 / §2.84.5、S35 场景与测试、根规范与 Skill 已合入主文档；`cli/src/lib/change-lint.ts` 实现与 UT-S35-196～UT-S35-201、ST-S35-36 已 verify PASS）；本提案 `[code]` 切片（升版、CHANGELOG、smoke runner 接线）实现完成、`openlogos verify` PASS。
2. **版本事实复核**：读取 `cli/package.json` 当前版本；计划时为 `0.15.15`，候选为其下一 patch `0.15.16`。若实施前已被其它提案升版，则候选改为「当时版本的下一 patch」、回滚版本改为「当时版本」，并在部署记录中写明实际值——本节版本号为计划值，不是钉死值。
3. 冻结当前本机全局：`command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`；计划时实测为 Homebrew 全局 prefix 下的 `0.15.15`。实际 prefix 与入口在部署前读取，不在测试或脚本中硬编码主机路径。
4. 固定回滚制品：当前全局版本（预期 `0.15.15`）的可回装 tarball 保存于 `cli/rollback/`，记录其 SHA-256；若该目录尚无 `0.15.15` 制品，则在冻结步骤从当前全局安装态（或同版本源码 `npm pack`）生成后再记录——**先有回滚制品，再动版本号**。

### 0.15.16 版本与制品身份

**经升版脚本 `cli/scripts/bump-version.mjs` 一次完成**（通则第 4 条）：`cli/package.json` 与 lockfile 根包、全部随包 plugin manifest（`plugin/`、`plugin-codex/`、`plugin-qoder/`、`plugin-workbuddy/`、`plugin-zcode/`）、`cli/src/lib/local-release-candidate.ts` 的 `LOCAL_RELEASE_CANDIDATE_VERSION`（→ `0.15.16`）/ `LOCAL_RELEASE_ROLLBACK_VERSION`（→ `0.15.15`），并由既有生成器重算 `cli/asset-manifest.json`（含 `skills/change-writer/SKILL.md` 合并后的新 hash——该文件已随来源提案 merge 改写，清单在来源提案代码阶段已按先例重算，升版后须再次由生成器写出）。**禁止手改** `asset-manifest.json` 与派生 hash。任一身份载体残留旧版本即判失败（`UT-S19-46`）；manifest 自洽由 `UT-S19-49` 守。在 `CHANGELOG.md` 既有位置补充 `0.15.16` 发布说明（Fixed：change-lint 前移后态测试 ID 重复判据，新码 `delta_test_id_duplicate`；Docs：MODIFIED 替换范围与逐章节拆块写作规范）。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm test` 必须为绿（通则第 6 条），含 UT-S35-196～UT-S35-201、ST-S35-36 与 `UT-S19-46` / `UT-S19-49`；`npm run build` 通过。
2. 真实 `npm pack`，记录 tarball 路径、字节数与 SHA-256；解包核对 CLI entry、`--version`、asset-manifest 自洽，以及随包 `skills/change-writer/SKILL.md` 与仓内 `skills/change-writer/SKILL.md` 逐字节一致（含「整节」边界与拆块示例）。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 tarball，从新 shell / 绝对入口执行；全部项目态在一次性临时项目内构造，**不得触碰本机全局 prefix、本仓活跃提案与用户其他仓库**：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| 事故形态前移 | 临时 launched 项目含五个并列 H2 的测试用例目标与「单块整篇 MODIFIED 吞并兄弟章节」的 test delta：候选 CLI `openlogos change-lint --format json` exit 2，`violations` 含 `delta_test_id_duplicate`，其 `path` 指向该 delta、message 含「合并后态行号」标注与 delta 内行号、fix_hint 含逐章节拆块指引；候选 CLI 真实 `openlogos merge` 于「change-lint 未通过」预检出口非零退出、无 `SPEC_MERGED`、目标字节不变 |
| 拆块闭环 | 同一临时项目把 delta 改为每个 H2 各一个同锚 MODIFIED：`change-lint` PASS、真实 `openlogos merge` 成功、合并后目标 ID 集合与合并前逐一一致 |
| 合法下沉边界 | 跨父链同名 H3 相对子节（不同 ID）、同父链同名相对子节（不同 ID）、序数锚 `[1]` 下正文重复根标题三种写法：`change-lint` 零该码且真实 merge 成功 |
| 整文件纳入 | 封装合法的 Markdown 整文件 CREATE test delta、payload 内两条同 ID 行：`change-lint` 报 `delta_test_id_duplicate`；封装不合法者只报 `non_markdown_delta_invalid` |
| Skill 分发 | 候选 CLI `openlogos init` / `openlogos sync` 产出的托管 `change-writer/SKILL.md` 与随包字节一致，含「整节」边界说明 |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径且 version 逐字一致 |
| 回滚演练 | 在隔离 prefix 以 `cli/rollback/` 旧制品回装，`--version` 回到旧版本；旧版对事故形态 `change-lint` 为 PASS（对照：证明差异确由候选引入） |

### 本机全局部署

矩阵与回滚演练通过后，以**同一** tarball 执行 `npm install -g <tarball>` 覆盖本机全局；新 shell 复核 identity 全同源候选版本（entry realpath / `--version` / package.json / asset-manifest）。随后在本仓以新全局 CLI 执行 `openlogos sync`，核对本仓 `logos/skills/change-writer/SKILL.md` 与随包 Skill 逐字节一致。记录部署身份（版本、tarball SHA-256、入口 realpath）与回滚入口（`cli/rollback/` 制品路径与 SHA-256），再按流程写 `DEPLOY_DONE` 并进入 smoke（SMOKE-core-211、SMOKE-core-212）。部署记录必须区分**源码回归证据**（`npm test`）与**实际安装态证据**（隔离矩阵与全局复核）。

### 失败处置与回滚边界

- 发布前检查、构建、隔离矩阵或回滚演练任一失败 → 不安装全局、不写 `DEPLOY_DONE`，输出失败点与修复建议；删除隔离 prefix 即回滚隔离环境。
- 已全局安装后发现问题 → 以 `cli/rollback/` 的 `0.15.15` 制品 `npm install -g` 回装；若本仓已 sync 新资产，用旧版本既有 `openlogos sync` 恢复托管副本。无数据迁移、无其它状态文件需清理。
- 不以手改本仓托管 Skill 或资产 manifest 作为修复或回滚手段；不以放宽 `change-lint` 判据或合成器复验「让矩阵变绿」。

### 追溯

- 功能规格：§2.85（后态测试 ID 重复判据的同源前移）、§2.84.5（一致性锁边界扩展）、§2.81（升版确定性动作）。
- 根规范 / Skill：`spec/change-management.md` `deltas/ 目录`（MODIFIED 替换范围）；`skills/change-writer/SKILL.md` 守恒写作规范「整节」边界。
- 场景：S35「后态测试 ID 重复判据的同源前移」；S19 发布与安装验证。
- 测试：UT-S35-196～UT-S35-201、ST-S35-36、`UT-S19-46`、`UT-S19-49`；安装态 smoke：SMOKE-core-211、SMOKE-core-212。
- 通则：本文件「发布前检查通则：环境事实不入 verify 期断言」。
- 来源提案：release-0-15-16-local（上游 lint-modified-sibling-section-collision）。

## OpenLogos 0.15.17 发布方案（目标既有测试欠债继承口径，本地全局）

### 部署目标与授权边界

把功能规格 §2.86「后态对目标既有测试欠债的继承口径」送进本机安装态：`buildTestChangeSet` 后态扫描对原样继承的目标既有欠债（按三元组计次预算判定的列数不一致行、按字节多重集判定的重复 ID）与前态同等宽容，`change-lint` L4 `delta_test_table_column_mismatch` 复用同一继承判定并以 spec-complete 完成标记为阶段边界；本提案引入或改动的欠债仍严格拒绝。判据只在安装态对宿主生效：仓内源码修好而全局 CLI 不更新，RunLogos 驱动的宿主项目仍会因目标文件既有欠债在 merge 合成期硬停于 `test-change-set-ambiguous-table` / `test-change-set-duplicate-id`（缺陷报告 `runlogos/logos/resources/reference/BUGREPORT-merge-legacy-table-debt-blocks-unrelated-proposal.md`，run `drv-muuiqcpr-8jmu`）。

授权来源：用户 2026-10-06 明确要求「生成新版本并且部署本机全局」（proposal 决策 C01，`category: deployment`）。本方案为**本地全局安装**（`npm install -g <tarball>`），**不含** `npm publish`、dist-tag、Git tag、GitHub Release、官网部署或 `git push`；不批量修改用户其他仓库。merge、verify、部署执行、smoke、archive 仍按项目执行门。本次随包 Skill 与根规范无改动，不需要额外的托管副本同步验收。

### 部署前置与冻结事实

1. 来源提案 fix-inherited-test-debt-merge-block 已归档（`d2e4636`；§2.86、§2.84.2 / §2.84.5 / §2.84.6 / §2.85.3 / §2.85.4 订正、S09 / S35 场景与测试已合入主文档；`cli/src/lib/test-change-set.ts`、`cli/src/lib/change-lint.ts` 实现与 UT-S35-202～UT-S35-215、ST-S35-37、UT-S09-382～UT-S09-384、ST-S09-151 已 verify PASS）；本提案 `[code]` 切片（升版、CHANGELOG、smoke runner）实现完成、`openlogos verify` PASS。
2. **版本事实复核**：读取 `cli/package.json` 当前版本；计划时为 `0.15.16`，候选为其下一 patch `0.15.17`。若实施前已被其它提案升版，则候选改为「当时版本的下一 patch」、回滚版本改为「当时版本」，并在部署记录中写明实际值——本节版本号为计划值，不是钉死值。
3. 冻结当前本机全局：`command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`；计划时实测为 Homebrew 全局 prefix 下的 `0.15.16`。实际 prefix 与入口在部署前读取，不在测试或脚本中硬编码主机路径。
4. 固定回滚制品：当前全局版本（预期 `0.15.16`）的可回装 tarball 保存于 `cli/rollback/`，记录其 SHA-256；若该目录尚无 `0.15.16` 制品，则在冻结步骤从当前全局安装态（或同版本源码 `npm pack`）生成后再记录——**先有回滚制品，再动版本号**。

### 0.15.17 版本与制品身份

**经升版脚本 `cli/scripts/bump-version.mjs` 一次完成**（通则第 4 条）：`cli/package.json` 与 lockfile 根包、全部随包 plugin manifest（`plugin/`、`plugin-codex/`、`plugin-qoder/`、`plugin-workbuddy/`、`plugin-zcode/`）、`cli/src/lib/local-release-candidate.ts` 的 `LOCAL_RELEASE_CANDIDATE_VERSION`（→ `0.15.17`）/ `LOCAL_RELEASE_ROLLBACK_VERSION`（→ `0.15.16`），并由既有生成器重算 `cli/asset-manifest.json`。**禁止手改** `asset-manifest.json` 与派生 hash。任一身份载体残留旧版本即判失败（`UT-S19-46`）；manifest 自洽由 `UT-S19-49` 守。在 `CHANGELOG.md` 既有位置补充 `0.15.17` 发布说明（Fixed：目标测试规格中原样继承的既有欠债——列数不一致行、同文件 / 跨目标重复 ID——不再阻断无关提案的 change-lint 与 merge；本提案引入或改动的欠债仍被拒；change-lint L4 列数检查合并后不重放），不改既有条目。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm test` 必须为绿（通则第 6 条），含 UT-S35-202～UT-S35-215、ST-S35-37、UT-S09-382～UT-S09-384、ST-S09-151 与 `UT-S19-46` / `UT-S19-49`；`npm run build` 通过。
2. 真实 `npm pack`，记录 tarball 路径、字节数与 SHA-256；解包核对 CLI entry、`--version`、asset-manifest 自洽，以及包内 `dist/lib/test-change-set.js` 导出 `inheritedAmbiguousRowKeys`（证明制品含本次判据，而非仅版本号变化）。

### 隔离 Prefix 行为矩阵

`mktemp -d` 一次性 npm prefix 安装固定 tarball，从新 shell / 绝对入口执行；全部项目态在一次性临时项目内构造，**不得触碰本机全局 prefix、本仓活跃提案与用户其他仓库**：

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| 事故形态放行 | 临时 launched 项目的测试规格目标含既有列数不一致行（表头 4 列、两行 5 列）与另一目标的同文件重复 ID，提案对两目标各写合规纯 ADDED：候选 CLI `openlogos change-lint --format json` exit 0；真实 `openlogos merge` 退出码 0、生成 `SPEC_MERGED`，合并后欠债行与重复记录逐字节保留 |
| MODIFIED 原样携带 | 整节替换只改同表合法行、原样携带欠债行：`change-lint` PASS、真实 merge 成功；合并后再次 `change-lint` 仍 PASS 且零 `delta_test_table_column_mismatch` |
| 新增欠债仍拒 | 在原样携带基础上追加一条与既有欠债行逐字节相同的行：`change-lint` exit 2 且 `violations` 含 `delta_test_table_column_mismatch`；真实 merge 于「change-lint 未通过」预检出口非零退出、无 `SPEC_MERGED`、目标字节不变 |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径且 version 逐字一致 |
| 回滚演练 | 在隔离 prefix 以 `cli/rollback/` 旧制品回装，`--version` 回到旧版本；旧版对「事故形态放行」夹具的真实 merge 非零退出于 `test-change-set-ambiguous-table`（对照：证明差异确由候选引入） |

### 本机全局部署

矩阵与回滚演练通过后，以**同一** tarball 执行 `npm install -g <tarball>` 覆盖本机全局；新 shell 复核 identity 全同源候选版本（entry realpath / `--version` / package.json / asset-manifest）。记录部署身份（版本、tarball SHA-256、入口 realpath）与回滚入口（`cli/rollback/` 制品路径与 SHA-256），再按流程写 `DEPLOY_DONE` 并进入 smoke（SMOKE-core-213、SMOKE-core-214）。部署记录必须区分**源码回归证据**（`npm test`）与**实际安装态证据**（隔离矩阵与全局复核）。

### 失败处置与回滚边界

- 发布前检查、构建、隔离矩阵或回滚演练任一失败 → 不安装全局、不写 `DEPLOY_DONE`，输出失败点与修复建议；删除隔离 prefix 即回滚隔离环境。
- 已全局安装后发现问题 → 以 `cli/rollback/` 的 `0.15.16` 制品 `npm install -g` 回装。无数据迁移、无其它状态文件需清理。
- 不以手改资产 manifest 作为修复或回滚手段；不以放宽 `change-lint` 或 `test-change-set` 判据「让矩阵变绿」。

### 追溯

- 功能规格：§2.86（后态对目标既有测试欠债的继承口径）、§2.84.2 / §2.84.5（L4 列数检查过滤与一致性锁边界）、§2.81（升版确定性动作）。
- 场景：S09「test-change-set 的捕获集变化」、S35「后态测试 ID 重复判据的同源前移」；S19 发布与安装验证。
- 测试：UT-S35-202～UT-S35-215、ST-S35-37、UT-S09-382～UT-S09-384、ST-S09-151、`UT-S19-46`、`UT-S19-49`；安装态 smoke：SMOKE-core-213、SMOKE-core-214。
- 通则：本文件「发布前检查通则：环境事实不入 verify 期断言」。
- 来源提案：release-0-15-17-local（上游 fix-inherited-test-debt-merge-block）。

## OpenLogos 0.15.18 发布方案（guard 以版本控制内容为保护对象，本地全局）

### 部署目标与授权边界

把 guard 新判据送进本机安装态和本仓托管副本。新判据包括：受保护内容判据、`guard.exempt` / `guard.unversioned` 两张清单、`.gitignore` 托管区块、Bash 事前轻判加事后检查、执行记录生命周期、保护范围变更须经人类确认、Cursor `afterShellExecution` 事后检查，另有 `openlogos ignore` / `openlogos exempt` 两个子命令（根规范 `spec/pretooluse-guard.md`、`spec/cursor-plugin.md`；功能规格「guard 以版本控制内容为保护对象」）。guard、事后检查引擎与 hook 注册都是随安装包和 sync 分发的托管资产。仓内源码修好以后，只要全局 CLI 和项目托管副本没有更新，用户现场仍会碰到 `npm ci` 被误拦、复合命令绕过写入门禁的问题。新子命令也必须装进全局 CLI 才能用。

授权来源：用户在本提案中明确回答「需要的」（proposal 决策 C08，`category: deployment`）。本方案为**本地全局安装**（`npm install -g <tarball>`），**不含** `npm publish`、dist-tag、Git tag、GitHub Release、官网部署或 `git push`。本方案也**不改写其他仓库的托管 guard**，包括引发本提案的 runlogos：其他仓库在用户自行执行新全局 CLI 的 `openlogos sync` 后才获得新判据，本方案不代为执行。merge、verify、部署执行、smoke、archive 仍按项目执行门。

### 部署前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS。
2. **版本事实复核**：读取 `cli/package.json` 的当前版本。计划时（2026-10-07）为 `0.15.17`，候选为下一 patch `0.15.18`。如果实施前已有其他提案升版，候选改为「当时版本的下一 patch」，回滚版本改为「当时版本」，并在部署记录中写明实际值。本节版本号是计划值，不是钉死值。
3. **冻结当前本机全局**：记录 `command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`。计划时实测为 Homebrew 全局 prefix（`/opt/homebrew`）下的 `0.15.17`。实际 prefix 与入口在部署前重新读取，不在测试或脚本中硬编码主机路径。
4. **固定回滚制品**：当前全局版本（预期 `0.15.17`）的可回装 tarball 保存为 `cli/rollback/miniidealab-openlogos-0.15.17.tgz`，并把其 SHA-256 写入部署记录。计划时 `cli/rollback/` 只有 `0.15.16` 及更早的制品，**尚无 `0.15.17`**。冻结步骤先从当前全局安装态（或 `0.15.17` 同版本源码 `npm pack`）生成该制品，再计算并记录 SHA-256。**先有回滚制品，再动版本号。**
5. **冻结本仓托管态**：记录本仓 `.claude/settings.json` 中 hook 注册的 SHA-256 与内容摘要、`.claude/openlogos/bin/guard-check` 的 SHA-256、`.gitignore` 的 SHA-256，并记录 `logos/.openlogos-runtime/` 当前是否存在。这些是回滚后的比对基准。

### 0.15.18 版本与制品身份

**经升版脚本 `cli/scripts/bump-version.mjs` 一次完成**（通则第 4 条）：

- 更新 `cli/package.json` 与 lockfile 根包；
- 更新全部随包 plugin manifest（`plugin/`、`plugin-codex/`、`plugin-qoder/`、`plugin-workbuddy/`、`plugin-zcode/`，以升版脚本既有清单为准）；
- 更新 `cli/src/lib/local-release-candidate.ts` 的 `LOCAL_RELEASE_CANDIDATE_VERSION`（→ `0.15.18`）和 `LOCAL_RELEASE_ROLLBACK_VERSION`（→ `0.15.17`）；
- 由既有生成器重算 `cli/asset-manifest.json`。

本次 asset-manifest 预期有以下变化，只能由生成器写出：

| 资产 | 变化 |
|---|---|
| `claude-plugin-template/bin/guard-check` | hash 变化（新判据、事前轻判、受限命令按权限模式请求宿主审批、补查与快照调用） |
| `claude-plugin-template/bin/guard-post-check.cjs` | **新增**条目（事后检查引擎，部署到 `.claude/openlogos/bin/guard-post-check.cjs`） |
| 随包 Skill / spec 副本 | 随来源规格 merge 变化的条目重算 hash |

计划时 asset-manifest 不含 `cursor-plugin-template/` 条目。Cursor 侧资产由 `cli/scripts/build-cursor-template.mjs` 生成并随包分发，包括 `hooks/hooks.json`（新增 `afterShellExecution` 条目）、`hooks/runtime.cjs`（新增 `shell-after` 模式与同口径规则表），以及部署为 `.cursor/hooks/openlogos-guard-post.cjs` 的引擎副本。这些资产的身份不靠 manifest，而在构建与 tarball 冻结步骤中逐字节核对。如果实施时生成器已把 Cursor 模板纳入 manifest，以生成器输出为准，不手工补写。

**禁止手改** `asset-manifest.json` 与派生 hash。任一身份载体残留旧版本即判失败（`UT-S19-46`）；manifest 自洽由 `UT-S19-49` 守。

在 `CHANGELOG.md` 既有位置补充 `0.15.18` 发布说明，不改既有条目：

- Changed：launched 且无活跃提案时，guard 以「会进入版本控制的代码与规格」为保护对象，依赖与产物写入不再需要立案。
- Added：`openlogos ignore` / `openlogos exempt` 子命令；`.gitignore` 托管区块；Bash 事后检查（PostToolUse / PostToolUseFailure / Stop）；Cursor `afterShellExecution`。
- Fixed：复合命令、重定向、`node -e`、脚本、`find -delete`、`git stash pop` 等写法绕过写入门禁的问题。
- Security：保护范围变更须经用户在宿主界面审批；`.gitignore`、`logos/logos.config.json`、git 元数据与 guard 自有状态不可豁免。
- Docs：更正 Cursor IDE preToolUse 强度声明。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm test`，必须全绿（通则第 6 条）。范围包括本提案在 `core-S40`、`core-S09`、`core-S01`、`core-S08`、`core-S20` 测试用例文件中新增的全部 UT/ST，以及 `UT-S19-46` / `UT-S19-49`；`npm run build` 也必须通过。
2. 执行真实 `npm pack`，记录 tarball 路径、字节数与 SHA-256，并在部署记录中把它标为本次**唯一候选制品**。之后的隔离验证、全局安装与回滚演练都只用这个文件，不再重新打包。
3. 解包核对以下各项，证明制品确实带有本次判据，而不只是版本号变化：
   - CLI entry、`--version`、asset-manifest 自洽；
   - 包内 `claude-plugin-template/bin/guard-check` 与仓内 `plugin/bin/guard-check` 逐字节一致；
   - 包内 `claude-plugin-template/bin/guard-post-check.cjs` 与仓内 `plugin/bin/guard-post-check.cjs` 逐字节一致，且两者 SHA-256 等于 asset-manifest 中对应条目；
   - 包内引擎唯一源为 `plugin/bin/guard-post-check.cjs`（Cursor 不另存副本）；隔离 prefix 中 cursor-adapter 部署出的 `.cursor/hooks/openlogos-guard-post.cjs` 与其逐字节一致；
   - Cursor 模板 `hooks/hooks.json` 含 `afterShellExecution`；
   - 包内 `dist/` 中 `CURSOR_HOOK_EVENTS` 含 `afterShellExecution`；
   - `openlogos --help` 列出 `ignore` 与 `exempt`。

### 隔离 Prefix 行为矩阵

用 `mktemp -d` 建一次性 npm prefix，安装固定 tarball，从新 shell 或绝对入口执行。全部项目态都在一次性临时 git 仓库内构造，**不得触碰本机全局 prefix、本仓活跃提案与用户其他仓库**。hook 一律以宿主真实 stdin 形态驱动安装态托管脚本：`PreToolUse` → 执行命令 → `PostToolUse` 或 `PostToolUseFailure`，输入含 `hook_event_name`、`tool_name`、`tool_input`、`tool_use_id`、`cwd`；`PostToolUse` 另带 `tool_response`。

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| 新建项目 init | 候选 CLI `openlogos init`（Claude Code 与 Cursor 各一个临时项目）满足下列各项：托管 `.claude/openlogos/bin/guard-check`、`.claude/openlogos/bin/guard-post-check.cjs` 与随包字节一致；`.claude/settings.json` 含 PreToolUse 既有条目，PostToolUse（matcher `Bash\|PowerShell\|BashOutput\|TaskOutput\|KillShell\|TaskStop`）、PostToolUseFailure（matcher `Bash\|PowerShell`）、Stop 条目指向 `guard-post-check.cjs`，且未注册 SessionEnd；`.cursor/hooks.json` 含 `afterShellExecution` 托管条目；`.cursor/hooks/openlogos-guard-post.cjs` 与引擎字节一致；`.gitignore` 托管区块含 `logos/.openlogos-runtime/` |
| 存量项目 sync | 临时项目预置 `0.15.17` 回滚制品产出的托管资产，以及用户自有 hook 条目和 `.gitignore` 用户内容。执行候选 `openlogos sync` 后：托管资产更新为随包字节；新 hook 条目注册；用户条目与 `.gitignore` 区块外内容逐字节不变；连续第二次 sync 不再改动 `.claude/settings.json`、`.cursor/hooks.json` 与 `.gitignore` 的字节 |
| 放行矩阵 | launched、无提案时以下调用全部 exit 0，且事后检查不报告：零依赖 `package.json` + lockfile 的真实 `npm ci`；`mkdir -p dist/x`；`cmd > dist/build.log`；Edit/Write 被忽略且未跟踪的 `dist/a.txt`；`guard.exempt` 默认路径；独立 `git checkout <分支>`；独立 `openlogos sync` |
| 阻断与事后检查 | 以下情况 exit 2 并列出变化文件与恢复命令（引擎 `restore` 子命令）：Edit/Write 已跟踪文件；`cd <根> && sed -i … src/a.js`、`node -e` 写 `src/` 的 PostToolUse；先改 `src/a.js` 再非零退出的 PostToolUseFailure；Write 被忽略的 `logos/resources/` 下非 exempt 规格；Edit `.gitignore`；exempt `docs/` 时 Edit `docs/.gitignore`；`node -e` 追加 `.git/config`；clean filter 下改写干净的已跟踪文件（过滤后 diff 为空）。另外，执行反馈给出的恢复命令后，`src/a.js`、`core.autocrlf=true` 下的 CRLF 文件与 clean filter 文件都与执行前逐字节一致；恢复后再次做相同修改会再次被报告 |
| 保护范围变更审批 | 以真实 hook 输入驱动 PreToolUse：独立调用 `openlogos exempt add src/` 在 `permission_mode` 为 `default` 时 exit 0，stdout 为 `permissionDecision: ask`；为 `bypassPermissions`、`dontAsk`、`auto` 或字段缺失时 exit 2；复合形态 exit 2 |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径，version 逐字一致 |
| 回滚演练 | 在隔离 prefix 用 `cli/rollback/miniidealab-openlogos-0.15.17.tgz` 回装，`--version` 回到 `0.15.17`。对「存量项目 sync」夹具执行旧版 sync，再执行下文「失败处置与回滚边界」第 3 条的残留清理，之后满足：托管 `guard-check` 恢复为旧字节；`.claude/settings.json` 与 `.cursor/hooks.json` 不再含指向 `guard-post-check.cjs` / `openlogos-guard-post.cjs` 的条目；旧 guard 对 `mkdir -p dist/x` 恢复为 exit 2（对照：证明差异确由候选引入）；用户条目逐字节不变 |

### 本机全局部署

隔离矩阵与回滚演练通过后，按以下顺序执行：

1. 用**同一** tarball 执行 `npm install -g <tarball>` 覆盖本机全局。在新 shell 中复核 identity 全部同源于候选版本：entry realpath、`--version`、package.json、asset-manifest。
2. 先写部署记录 `logos/resources/verify/deployment-report.md`，内容包括：
   - 部署身份：版本、tarball 路径与 SHA-256、入口 realpath；
   - 回滚入口：`cli/rollback/miniidealab-openlogos-0.15.17.tgz` 的路径与 SHA-256；
   - 冻结的本仓托管态 SHA-256；
   - 源码回归证据（`npm test`）与实际安装态证据（隔离矩阵与全局复核），两者分开写。
3. 在本仓用新全局 CLI 执行 `openlogos sync`，作为**当前会话的最后一次 Bash 调用**。然后核对：
   - `.claude/openlogos/bin/guard-check`、`.claude/openlogos/bin/guard-post-check.cjs` 与随包字节一致；
   - `.claude/settings.json` 含上文矩阵列出的全部 hook 条目；
   - `.gitignore` 新增托管区块，区块外内容逐字节不变。

   以上读回结果追加到部署记录。sync 写入的 `.gitignore` 托管区块是本提案范围内的预期产物，在部署记录中列出其 diff，随本提案后续提交入库。
4. 结束当前会话，在新会话中继续，原因见下文「本仓切换风险与应对」。在新会话中确认 SessionStart 注入正常、`logos/.openlogos-runtime/` 下无异常待报告项，再按流程写 `DEPLOY_DONE` 并进入 smoke（SMOKE-core-215～SMOKE-core-222）。

### 本仓切换风险与应对

本仓 sync 完成后，新的托管 guard 立即对**当前会话**生效。PreToolUse 的命令路径不变，下一次工具调用就会执行新字节。风险与应对如下：

| 风险 | 影响与应对 |
|---|---|
| 新判据误拦后续部署步骤 | 部署发生在本提案归档前，`logos/.openlogos-guard` 仍在，guard 走「有活跃提案」分支：提案范围收窄逻辑不变，各检查点只维护执行记录（关闭、去重），不报告变化。「launched、无提案」的新判据要到 archive 删除 guard 文件后才生效，影响可控。部署期间不得手动删除 guard 文件；手动删除会造成 C12 所说的边界缺失 |
| 当前会话 hook 注册不同步 | 宿主可能只在会话启动时读取 `.claude/settings.json` 的 hook 注册，是否热加载以实测为准。如果不热加载，sync 后的当前会话里新 PreToolUse 会拍快照，但新注册的 PostToolUse / PostToolUseFailure / Stop 不会触发，执行记录拿不到结束证据，会长期保持打开（C12）。应对：sync 作为当前会话最后一次 Bash 调用，sync 本身由旧 guard 判定，不产生记录；sync 后立即结束会话，在新会话中执行 `deploy-done`、smoke、archive。如果切换前仍产生了未关闭记录，在部署记录中列出其 `record_id`；它们产生于提案期间，archive 的 `boundary-end` 会把基线更新为当时内容，不会把提案期间的改动误报为未立案修改 |
| 运行时目录出现在工作区 | 新 guard 首次拍快照时创建 `logos/.openlogos-runtime/`，包括 `guard-records/`（含关闭墓碑 `<id>.closed`）、`pending-reports.jsonl`、`reported.jsonl`、原始字节基线缓存 `raw-baseline.json`、项目级锁 `state.lock`、拿不到锁时的溢出目录 `pending-spill/`。首次建立 `raw-baseline.json` 时会对全部已跟踪文件做一次 `git hash-object -w --no-filters`，本仓文件较多，首次检查耗时会明显高于后续检查，属预期，耗时写入部署记录。本仓 `.gitignore` 的 `/logos/*` 已忽略该目录，sync 写入的托管区块也固定包含 `logos/.openlogos-runtime/`，因此它不会进入 `git status` 的未跟踪列表。该目录是 guard 自有状态，属于不可豁免项：AI 的 Edit/Write 与可确定目标的 Bash 写入一律被阻断，只由引擎写入。部署后用 `git check-ignore -v logos/.openlogos-runtime/x` 读回确认，并写入部署记录 |
| `.gitignore` 变成受保护内容 | `.gitignore` 已移出硬编码白名单。sync 对托管区块的写入按 C13 视为独立 openlogos 调用，不报告；归档后，AI 直接编辑 `.gitignore` 需要立案，托管条目的增删需要走 `openlogos ignore`（由宿主弹出审批，用户批准后执行） |

### 失败处置与回滚边界

1. 发布前检查、构建、隔离矩阵或回滚演练任一失败：不安装全局、不 sync 本仓、不写 `DEPLOY_DONE`，输出失败点与修复建议。删除隔离 prefix 即可回滚隔离环境。
2. 已全局安装、本仓尚未 sync 时发现问题：用 `cli/rollback/miniidealab-openlogos-0.15.17.tgz` 执行 `npm install -g` 回装，新 shell 复核 `--version` 为 `0.15.17`。
3. 本仓已 sync 后发现问题，按以下步骤回滚：
   1. 先完成第 2 条的全局回装。
   2. 在本仓用旧版 CLI 执行 `openlogos sync`，恢复托管 `guard-check`。
   3. 旧版不认识新注册，要清理残留：从 `.claude/settings.json` 中删除 command 含 `guard-post-check.cjs` 的 PostToolUse / PostToolUseFailure / Stop 条目；如果本仓部署了 Cursor 托管资产，从 `.cursor/hooks.json` 中删除含 `openlogos-runtime.cjs shell-after` 的 `afterShellExecution` 条目；删除 `.claude/openlogos/bin/guard-post-check.cjs` 与 `.cursor/hooks/openlogos-guard-post.cjs`。不清理会导致「旧 guard 加新引擎」的混装状态。
   4. 删除 `logos/.openlogos-runtime/`。
   5. `.gitignore` 托管区块只包含忽略条目，对旧版无副作用，可以保留；如需还原，用冻结时的 SHA-256 比对后以 `git checkout -- .gitignore` 恢复。
   6. 回滚后读回 `.claude/settings.json` 与托管 `guard-check` 的 SHA-256，与「冻结本仓托管态」的记录一致即完成。
4. 本次无数据迁移。`logos.config.json` 新增的 `guard.unversioned` / `guard.exempt` 是可选字段，旧版忽略未知字段，无需回退。
5. 回滚只删除第 3 条点名的残留注册与文件，不以手改托管 `guard-check` 或资产 manifest 作为修复手段，也不以放宽判据「让矩阵变绿」。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`。push 仍是 archive 之后的人类确认点。
- 不改写其他仓库（包括 runlogos）的托管 guard、`.claude/settings.json`、`.cursor/hooks.json` 或 `.gitignore`。
- 不在部署步骤中修改 `logos/logos.config.json` 的 `guard` 字段，本仓沿用内置默认清单。
- 不执行 `git rm --cached`。

### 追溯

- 根规范：`spec/pretooluse-guard.md`（受保护内容判据、事前轻判与事后检查、执行记录生命周期、保护范围变更的宿主审批）；`spec/cursor-plugin.md`（`afterShellExecution` 接线与能力声明）；`spec/logos.config.schema.json`（`guard.unversioned` / `guard.exempt`）。
- 功能规格：「guard 以版本控制内容为保护对象」及版本管理范围配置相关章节；CLI 交互设计中的 `ignore` / `exempt` 子命令。
- 场景：S40 版本管理范围配置；S09 launched 无提案时按版本控制内容判定；S08 sync 注册 hook 与分发新 guard；S01 / S20 建议忽略确认；S19 发布与安装验证。
- 测试：`core-S40`、`core-S09`、`core-S01`、`core-S08`、`core-S20` 测试用例文件中本提案新增的 UT/ST，以及 `UT-S19-46`、`UT-S19-49`；安装态 smoke：SMOKE-core-215～SMOKE-core-222。
- 通则：本文件「发布前检查通则：环境事实不入 verify 期断言」。
- 来源提案：guard-versioned-content-scope（决策 C08；验收标准 10）。

## OpenLogos 0.15.19 发布方案（提案阶段部署方案检查与 Claude Code 回复语言设置，本地全局）

### 部署目标与授权边界

把两项已实现的 CLI 行为装进本机全局安装态，并刷新本仓托管资产：

1. **提案阶段部署方案检查**（来源提案 `deploy-plan-gate-release-0-15-19`，功能规格 §2.90）：change-lint L5 对声明需要部署的提案判定部署方案覆盖，缺失报 `deployment_plan_missing`、引用无法解析报 `deployment_plan_reference_unresolved`，Plan Package 同步投影。
2. **Claude Code 项目回复语言设置**（来源提案 `sync-claude-response-language`，已归档；功能规格 §2.89）：`init` / `adopt` / `sync` 按项目 `locale` 往 `.claude/settings.json` 写入顶层 `language`。

两项都只有装进全局 CLI 才对用户生效：仓内源码修好以后，用户运行的仍是全局 `openlogos`。

授权来源：用户 2026-10-09 裁定（本提案决策 C01：「原提案现在收尾把，新提案把部署写清楚」），发布形态沿用 0.15.17 / 0.15.18 的本机全局安装（`npm install -g <tarball>`）。本方案**不含** `npm publish`、dist-tag、Git tag、GitHub Release、官网部署或 `git push`。merge、verify、部署执行、smoke、archive 仍按项目执行门；`--auto` 下由本次 deliver 门 `gate_auto_passed=true` 放行部署执行。

**不改写其他仓库**，包括 runlogos。runlogos 的项目 `.claude/settings.json` 要在用户另行授权后，由用户（或经用户明确授权的 AI）在 runlogos 项目根执行新全局 CLI 的 `openlogos sync` 才会写入 `language`；本方案不代为执行，部署记录中只写出该提醒。

### 部署前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS；`sync-claude-response-language` 的规格与代码已入库（提交 `f356c2a`、`5fafadc`）。
2. **版本事实复核**：读取 `cli/package.json` 当前版本。计划时（2026-10-09）为 `0.15.18`，候选为下一 patch `0.15.19`。若实施前已有其他提案升版，候选改为「当时版本的下一 patch」、回滚版本改为「当时版本」，并在部署记录写明实际值。本节版本号是计划值，不是钉死值。
3. **冻结当前本机全局**：记录 `command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`。计划时实测为 `/opt/homebrew/bin/openlogos`、`0.15.18`。实际值在部署前重新读取，不在测试或脚本中硬编码主机路径。
4. **先有回滚制品，再动版本号**：计划时 `cli/rollback/` 最新只有 `0.15.17`，**尚无 `0.15.18`**。回滚制品必须能恢复**本次发布前实际装在全局的内容**，而不只是同一个版本号——计划时仓内源码版本号同为 `0.15.18`，但已包含 `sync-claude-response-language` 的 `language` 写入，本提案实现后还会包含新 L5，而全局安装的 `0.15.18` 两者都没有。因此：
   1. **来源**：只从当前全局安装目录冻结，即在 `$(npm prefix -g)/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，产出 `cli/rollback/miniidealab-openlogos-0.15.18.tgz`。**禁止**从当前工作树打包，也禁止仅凭 `package.json` 版本号相同就认定可用。全局安装目录不可用时，只能改用与该安装包逐字节一致的已有固定制品或已发布提交；无法证明一致即停止部署，不另找来源。
   2. **内容身份**：解包后逐文件计算 SHA-256，与全局安装目录中同名文件比对，`dist/` 下全部文件必须一致；另确认包内 `dist/commands/init.js` 不含 `mergeClaudeLanguageSetting`，`dist/lib/proposal-lifecycle.js` 不含 `evaluateDeploymentPlanCoverage`。
   3. **旧行为验证**：在一次性隔离 prefix 中试装该制品：`--version` 为 `0.15.18`；`openlogos init --locale zh --ai-tool claude-code` 生成的 `.claude/settings.json` **不含** `language`；对「L5 缺部署方案」夹具（见下文隔离矩阵）运行 `openlogos change-lint` 结果为 exit 0。
   4. **记录**：来源安装路径（或固定制品路径 / 提交号）、制品字节数与 SHA-256、上述内容比对结果与两条旧行为证据，写入部署记录。第 1～3 项任一不满足即判发布前检查失败，不得进入升版。
5. **冻结本仓托管态**：记录本仓 `.claude/settings.json`（已入库；计划时只有顶层 `hooks`，无 `language`）与 `.claude/settings.local.json`（未入库）的 SHA-256，以及 `.claude/openlogos/bin/` 下托管脚本的 SHA-256。这些是回滚后的比对基准。

### 0.15.19 版本与制品身份

**经升版脚本一次完成**（通则第 4 条）：执行 `node cli/scripts/bump-version.mjs 0.15.19`，由脚本一次更新 `cli/package.json` 与 lockfile 根包、全部随包 plugin manifest（以脚本 `VERSION_CARRIERS` 清单为准）、`cli/src/lib/local-release-candidate.ts` 的 `LOCAL_RELEASE_CANDIDATE_VERSION`（→ `0.15.19`）与 `LOCAL_RELEASE_ROLLBACK_VERSION`（→ `0.15.18`），并调用既有生成器重算 `cli/asset-manifest.json`。

本次 asset-manifest 预期变化只能由生成器写出：

| 资产 | 变化 |
|---|---|
| `dist/i18n.js` | hash 变化（新增 `init.claudeLanguageCustom` 中英文提示；若 L5 新文案进入 i18n，同样体现在此） |
| payload `version` 与 `payloadHash` | 随升版重算 |

**禁止手改** `asset-manifest.json` 与派生 hash。任一身份载体残留旧版本即判失败（`UT-S19-46`）；manifest 自洽由 `UT-S19-49` 守。

在 `CHANGELOG.md` 既有位置补充 `0.15.19` 发布说明，不改既有条目：

- Added：`init` / `adopt` / `sync` 按项目 `locale` 往 `.claude/settings.json` 写入 `language`（`zh` → `chinese`、`en` → `english`）；托管值随 locale 跟随，自定义值保留并提示，损坏的 JSON 原样保留。
- Added：change-lint L5 对声明需要部署的提案检查部署方案覆盖（`deployment_plan_missing` / `deployment_plan_reference_unresolved`），Plan Package 同步投影。
- Fixed：顶层不是 JSON 对象的 `.claude/settings.json` 在 hooks 合并时不再被改写。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm test`，必须全绿（通则第 6 条），范围包括 UT-S08-79～UT-S08-83、ST-S08-42～ST-S08-43、UT-S35-216～UT-S35-224、ST-S35-38～ST-S35-39 与 `UT-S19-46` / `UT-S19-49`；`npm run build` 通过。
2. 执行真实 `npm pack`，记录 tarball 路径、字节数与 SHA-256，并在部署记录中标为本次**唯一候选制品**。之后的隔离验证、全局安装与回滚演练都只用这个文件，不再重新打包。
3. 解包核对，证明制品带有本次两项行为，而不只是版本号变化：
   - CLI entry、`--version` 为候选版本，包内 asset-manifest 自洽；
   - 包内 `dist/commands/init.js` 导出 `mergeClaudeLanguageSetting` 与 `CLAUDE_LANGUAGE_BY_LOCALE`；
   - 包内 `dist/lib/proposal-lifecycle.js` 导出 `evaluateDeploymentPlanCoverage`；
   - 包内 `dist/i18n.js` 含 `init.claudeLanguageCustom` 的中英文文案。

### 隔离 Prefix 行为矩阵

用 `mktemp -d` 建一次性 npm prefix，安装固定 tarball，从新 shell 或绝对入口执行。全部项目态都在一次性临时目录内构造，**不得触碰本机全局 prefix、本仓活跃提案与用户其他仓库**，也不读写用户级 `~/.claude/settings.json`。

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| L5 缺部署方案 | 临时 launched 项目中按 S35「L5 部署方案覆盖判定」构造需要部署提案（无部署方案任务、无 delta、无依据）：候选 `openlogos change-lint --format json` exit 2，`violations` 含 `deployment_plan_missing` |
| L5 delta 覆盖 | 同一提案在 `[delta]` 追加 `deltas/prd/3-technical-plan/3-deployment/` 任务：exit 0 |
| L5 引用覆盖 | 改为在部署影响段写一行「部署方案依据：<临时部署方案中唯一的版本章节标题>」：exit 0；改成不存在的标题：exit 2，`violations` 含 `deployment_plan_reference_unresolved` |
| L5 不适用回归 | 「是否需要部署：否」且无 `[deploy]` 的提案：exit 0，L5 行与 `0.15.18` 回滚制品在同一夹具上的输出逐字一致 |
| `language` 新建 | 候选 `openlogos init --locale zh --ai-tool claude-code`：`.claude/settings.json` 含 `"language": "chinese"`；`--locale en` 的另一项目得到 `"english"` |
| `language` 存量 sync | 用冻结时已通过内容身份与旧行为验证的 `0.15.18` 回滚制品，在另一隔离 prefix 中 init 的 zh 项目（无 `language`），另加用户自有 hook 条目与 `permissions` 键：候选 `openlogos sync` 后含 `"language": "chinese"`，其它字段的值与用户条目顺序不变；连续第二次 sync `.claude/settings.json` 字节不变 |
| `language` 边界 | 预置 `"language": "japanese"`：sync 后保持不变，stdout 恰有一行自定义值提示；把 locale 改为 en 后托管值 `"chinese"` 更新为 `"english"`；非法 JSON 的 `.claude/settings.json` 字节不变；预置的 `.claude/settings.local.json` 字节不变 |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径，`--version` 逐字一致 |
| 回滚演练 | 在隔离 prefix 用 `cli/rollback/miniidealab-openlogos-0.15.18.tgz` 回装（SHA-256 与冻结记录一致），`--version` 回到 `0.15.18`；「L5 缺部署方案」夹具在回滚版本上 exit 0（对照：证明差异确由候选引入）；「`language` 存量 sync」夹具用回滚版本再 sync 一次，退出码 0，`language` 键保留不动（旧版不认识也不删除该键，属预期） |

### 本机全局部署

隔离矩阵与回滚演练通过后，按以下顺序执行：

1. 用**同一** tarball 执行 `npm install -g <tarball>` 覆盖本机全局，在新 shell 中复核 entry realpath、`--version`、package.json、asset-manifest 全部同源于候选版本。
2. 写部署记录 `logos/resources/verify/deployment-report.md`，内容包括：部署身份（版本、tarball 路径与 SHA-256、入口 realpath）；回滚入口（`cli/rollback/miniidealab-openlogos-0.15.18.tgz` 的路径与 SHA-256）；冻结的本仓托管态 SHA-256；源码回归证据（`npm test`）与安装态证据（隔离矩阵与全局复核），两者分开写。
3. 在本仓项目根用新全局 CLI 执行 `openlogos sync`，然后读回核对：`.claude/settings.json` 含 `"language": "chinese"`，`hooks` 的值与冻结时相同；`.claude/settings.local.json` 字节不变。读回结果与 `.claude/settings.json` 的 diff（只新增 `language` 一行）追加到部署记录；该文件已入库，变更随本提案后续提交入库。
4. 在本仓对本提案运行新全局 CLI 的 `openlogos change-lint --slug deploy-plan-gate-release-0-15-19`：本提案 `[delta]` 含部署方案任务，L5 应通过、exit 0。结果写入部署记录，作为新判定在真实项目上的自检。
5. 部署记录末尾写明 runlogos 提醒：「runlogos 项目需由用户授权后在其项目根执行 `openlogos sync`，才会写入 `language`」。随后经 `openlogos deploy-done` 受控落标，再按流程进入 smoke（SMOKE-core-223～SMOKE-core-225）。

### 本仓切换风险与应对

| 风险 | 影响与应对 |
|---|---|
| 当前会话语言设置变化 | 本仓 sync 写入 `"language": "chinese"`，与本仓 `locale: zh` 一致；Claude Code 可能在下一次会话才读取。只影响回复语言，不影响任何流程判定，无需特别处置 |
| 本仓其它未归档提案在新 L5 下变红 | 计划时 `logos/changes/` 下除本提案外只有 `archive/`，无其它进行中提案；如实施时出现新的进行中提案且声明需要部署，按 fix_hint 补部署方案任务或「部署方案依据」，不回退本次部署 |
| sync 改写其它托管资产 | 沿用既有 sync 规则；本次随包资产只有 `dist/i18n.js` 与版本号变化，托管 bin 预期不变。读回时比对 `.claude/openlogos/bin/` 下 SHA-256 与冻结值，不一致写入部署记录并说明来源 |

### 失败处置与回滚边界

1. 发布前检查、构建、隔离矩阵或回滚演练任一失败：不安装全局、不 sync 本仓、不写 `DEPLOY_DONE`，输出失败点与修复建议；删除隔离 prefix 即可回滚隔离环境。
2. 已全局安装、本仓尚未 sync 时发现问题：用 `cli/rollback/miniidealab-openlogos-0.15.18.tgz` 执行 `npm install -g` 回装，新 shell 复核 `--version` 为 `0.15.18`。
3. 本仓已 sync 后发现问题：先按第 2 条回装全局；再在本仓用旧版 CLI 执行 `openlogos sync` 恢复托管资产；`.claude/settings.json` 中的 `language` 旧版不会删除，如需还原，用冻结时的 SHA-256 比对后以 `git checkout -- .claude/settings.json` 恢复。回滚后读回 `.claude/settings.json` 与托管脚本的 SHA-256，与冻结值一致即完成。
4. 本次无数据迁移；`logos.config.json` 无新增字段，无需回退。
5. 回滚不以手改托管资产或 asset-manifest 作为修复手段，也不以放宽 L5 判定「让矩阵变绿」。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`；push 仍是 archive 之后的人类确认点。
- 不改写其他仓库（包括 runlogos）的任何文件，不在其项目根运行任何命令。
- 不改写用户级 `~/.claude/settings.json` 与本仓 `.claude/settings.local.json`。
- 不在部署步骤中修改 `logos/logos.config.json`。

### 追溯

- 功能规格：§2.89「Claude Code 项目回复语言设置托管」、§2.90「change-lint L5 部署方案覆盖」。
- CLI 交互设计：§2.42「change-lint L5 部署方案覆盖违规体验」。
- 场景：S08「S08 sync 合并 Claude Code 项目回复语言设置时序」、S35「L5 部署方案覆盖判定」、S19 发布与安装验证。
- 测试：UT-S08-79～UT-S08-83、ST-S08-42～ST-S08-43、UT-S35-216～UT-S35-224、ST-S35-38～ST-S35-39、`UT-S19-46`、`UT-S19-49`；安装态 smoke：SMOKE-core-223～SMOKE-core-225。
- 通则：本文件「发布前检查通则：环境事实不入 verify 期断言」。
- 来源提案：deploy-plan-gate-release-0-15-19（决策 C01、C02、C03）；sync-claude-response-language（已归档，决策 C01～C03）。

## OpenLogos 0.15.20 发布方案（verify / smoke / guard 修复与 merge 增量修正，本地全局）

### 部署目标与授权边界

把五项已实现的 CLI 行为装进本机全局安装态，并刷新本仓托管资产：

1. **verify 预跑失败进入门禁**（来源提案 `verify-smoke-guard-fixes-0-15-20`，功能规格 §2.7、§2.75.1）：预跑命令任一段非零退出即 FAIL（`pre_run_failed`），JSON 给出有界输出尾部。
2. **smoke 平台不可执行例外**（同上，§2.48.5）：本提案必要用例的 skip 默认判 `required_cases_skipped`，`reason_code:"platform-unavailable"` 且 `detail` 非空时放行并单独列出。
3. **guard 非 git 回落逐段判定**（同上，根规范 `spec/pretooluse-guard.md`「Bash 非 git 回落的复合命令逐段判定」）：复合命令拆段判定，写入段相对目标按有效工作目录解析。
4. **merge 增量修正失败文案**（同上，§2.84.3「增量修正路径的状态声明」）：三档如实措辞，修正路径不再建议 `git checkout logos/resources/`。
5. **merge 增量修正与 status `spec_amend` 投影**（来源提案 `merge-amend-merged-change`，已归档；§2.69.4）：已合并提案修改 delta 后同一条 `openlogos merge` 执行增量修正。

五项都只有装进全局 CLI（guard 还需经本仓 `openlogos sync` 分发）才对用户生效。RunLogos 的 `adapt-upstream-merge-amend` 依赖第 5 项。

授权来源：用户 2026-10-09 裁定（本提案决策 C06：「后面这个提案再部署，第一个不部署，部署的时候，打包新版本部署本地全局，不推送」），发布形态沿用 0.15.18 / 0.15.19 的本机全局安装（`npm install -g <tarball>`）。本方案**不含** `npm publish`、dist-tag、Git tag、GitHub Release、官网部署或 `git push`。merge、verify、部署执行、smoke、archive 仍按项目执行门；`--auto` 下由本次 deliver 门 `gate_auto_passed=true` 放行部署执行。

**不改写其他仓库**，包括 runlogos：不在其项目根运行任何命令（含 `openlogos sync`）；部署记录中写明「runlogos 需由用户授权后自行 sync 才能获得新 guard」。

### 部署前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS；`merge-amend-merged-change` 已归档（提交 `9b7746a`）。
2. **版本事实复核**：读取 `cli/package.json` 当前版本。计划时（2026-10-09）为 `0.15.19`，候选为下一 patch `0.15.20`。若实施前已有其他提案升版，候选改为「当时版本的下一 patch」、回滚版本改为「当时版本」，并在部署记录写明实际值。本节版本号是计划值，不是钉死值。
3. **冻结当前本机全局**：记录 `command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`。计划时为 `/opt/homebrew/bin/openlogos`、`0.15.19`。实际值在部署前重新读取，不在测试或脚本中硬编码主机路径。
4. **先有回滚制品，再动版本号**：计划时 `cli/rollback/` 最新只有 `0.15.18`，**尚无 `0.15.19`**。回滚制品必须能恢复**本次发布前实际装在全局的内容**，而不只是同一个版本号——仓内源码版本号同为 `0.15.19`，但已包含 merge 增量修正与本提案修复，全局安装的 `0.15.19` 都没有。因此：
   1. **来源**：只从当前全局安装目录冻结，即在 `$(npm prefix -g)/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，产出 `cli/rollback/miniidealab-openlogos-0.15.19.tgz`。**禁止**从当前工作树打包，也禁止仅凭版本号相同认定可用。全局安装目录不可用时，只能改用与该安装包逐字节一致的已有固定制品或已发布提交；无法证明一致即停止部署。
   2. **内容身份**：解包后逐文件计算 SHA-256，与全局安装目录中同名文件比对，`dist/` 下全部文件必须一致；另确认包内不存在 `dist/lib/merge-amend.js`，`dist/commands/verify.js` 不含 `pre_run_failed`。
   3. **旧行为验证**：在一次性隔离 prefix 中试装该制品：`--version` 为 `0.15.19`；对「verify 预跑失败」夹具（见下文隔离矩阵）`gate.reason` 不为 `pre_run_failed`。
   4. **记录**：来源安装路径（或固定制品路径 / 提交号）、制品字节数与 SHA-256、内容比对结果与旧行为证据，写入部署记录。第 1～3 项任一不满足即判发布前检查失败，不得进入升版。
5. **冻结本仓托管态**：记录本仓 `.claude/openlogos/bin/` 下托管脚本（含 `guard-check`）与 `.claude/settings.json` 的 SHA-256，作为回滚后的比对基准。

### 0.15.20 版本与制品身份

**经升版脚本一次完成**（通则第 4 条）：执行 `node cli/scripts/bump-version.mjs 0.15.20`，由脚本一次更新 `cli/package.json` 与 lockfile 根包、全部随包 plugin manifest（以脚本 `VERSION_CARRIERS` 清单为准）、`cli/src/lib/local-release-candidate.ts` 的 `LOCAL_RELEASE_CANDIDATE_VERSION`（→ `0.15.20`）与 `LOCAL_RELEASE_ROLLBACK_VERSION`（→ `0.15.19`），并调用既有生成器重算 `cli/asset-manifest.json`。

本次 asset-manifest 预期变化只能由生成器写出：

| 资产 | 变化 |
|---|---|
| `plugin/bin/guard-check`（随包 guard 模板） | hash 变化（逐段判定与有效工作目录） |
| `dist/i18n.js` | hash 变化（修正路径失败文案等新增 i18n 键，若有） |
| payload `version` 与 `payloadHash` | 随升版重算 |

**禁止手改** `asset-manifest.json` 与派生 hash。任一身份载体残留旧版本即判失败（`UT-S19-46`）；manifest 自洽由 `UT-S19-49` 守。

在 `CHANGELOG.md` 既有位置补充 `0.15.20` 发布说明，不改既有条目：

- Added：已合并提案修改 delta 后，同一条 `openlogos merge` 执行增量修正；`status` 投影 `spec_amend`（merge-amend-merged-change）。
- Fixed：verify 预跑命令失败不再沿用旧结果判定，门禁 FAIL（`pre_run_failed`），JSON 给出命令输出尾部。
- Fixed：smoke 门对平台不可执行的必要用例 skip（`reason_code:"platform-unavailable"`）放行并单独列出；其余必要用例 skip 仍拦截。
- Fixed：非 git 项目 guard 回落判定按段判定复合命令，`cd` 后的相对写入按有效工作目录解析。
- Fixed：merge 增量修正失败时按三档如实报告，不再建议 `git checkout logos/resources/`。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm test`，必须全绿（通则第 6 条），范围包括 UT-S13-81～UT-S13-88、ST-S13-23～ST-S13-24、UT-S19-51～UT-S19-56、ST-S19-23～ST-S19-24、UT-S09-448～UT-S09-458、ST-S09-202～ST-S09-204，merge 增量修正的 UT-S09-429～UT-S09-447、ST-S09-196～ST-S09-201、UT-S11-91～UT-S11-95、ST-S11-50～ST-S11-51，以及 `UT-S19-46` / `UT-S19-49`；`npm run build` 通过。
2. 执行真实 `npm pack`，记录 tarball 路径、字节数与 SHA-256，并在部署记录中标为本次**唯一候选制品**。之后的隔离验证、全局安装与回滚演练都只用这个文件，不再重新打包。
3. 解包核对，证明制品带有本次行为，而不只是版本号变化：
   - CLI entry、`--version` 为候选版本，包内 asset-manifest 自洽；
   - 包内存在 `dist/lib/merge-amend.js` 与 `dist/lib/merge-baseline.js`；
   - 包内 `dist/commands/verify.js` 含 `pre_run_failed`，`dist/commands/smoke.js` 含 `platform-unavailable`；
   - 包内随包 guard 模板与 asset-manifest 对应条目的 SHA-256 一致。

### 隔离 Prefix 行为矩阵

用 `mktemp -d` 建一次性 npm prefix，安装固定 tarball，从新 shell 或绝对入口执行。全部项目态都在一次性临时目录内构造，**不得触碰本机全局 prefix、本仓活跃提案与用户其他仓库**。

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| verify 预跑失败 | 临时项目的 `pre_run_command` 为「失败后回滚账本」的运行器（S13 夹具口径）：候选 `openlogos verify --format json` 的 `gate.reason=="pre_run_failed"`，`pre_run.commands[0]` 带非空 `stderr_tail`；`acceptance-report.md` 不含命令输出 |
| smoke 平台不可执行 | 临时项目按 S19 夹具口径：本提案用例以 `platform-unavailable` + 非空 detail skip → PASS 且列入 `platform_skipped_cases`；去掉 `reason_code` → FAIL `required_cases_skipped` |
| guard 逐段判定 | 非 git 临时项目经候选 `openlogos init` + 置 launched + `openlogos sync` 部署 guard：对 `ls && rm -rf src`、`true; rm src/x`、`cd src && rm ../src/a.ts`、`cd "$D" && rm a.ts` 喂 hook JSON 均 exit 2；`ls && cat x`、`cd src && cat a.ts` exit 0 |
| merge 增量修正 | 临时 git 项目：首次 `merge --format json` 为 `merged` → 未改 delta 再次为 `already-merged` → 改 delta 后为 `amended`，`status --format json` 的 `spec_amend.pending` 依次为 false / true / false；再手工改动一个已应用目标并改 delta → 非零退出 `MERGE_AMEND_DRIFT`，message 为修正路径档 A 文案且不含 `git checkout logos/resources/` |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径，`--version` 逐字一致 |
| 回滚演练 | 在隔离 prefix 用 `cli/rollback/miniidealab-openlogos-0.15.19.tgz` 回装（SHA-256 与冻结记录一致），`--version` 回到 `0.15.19`；「verify 预跑失败」夹具在回滚版本上 `gate.reason` 不为 `pre_run_failed`（对照：证明差异确由候选引入） |

### 本机全局部署

隔离矩阵与回滚演练通过后，按以下顺序执行：

1. 用**同一** tarball 执行 `npm install -g <tarball>` 覆盖本机全局，在新 shell 中复核 entry realpath、`--version`、package.json、asset-manifest 全部同源于候选版本。
2. 写部署记录 `logos/resources/verify/deployment-report.md`：部署身份（版本、tarball 路径与 SHA-256、入口 realpath）；回滚入口（`cli/rollback/miniidealab-openlogos-0.15.19.tgz` 的路径与 SHA-256）；冻结的本仓托管态 SHA-256；源码回归证据（`npm test`）与安装态证据（隔离矩阵与全局复核），两者分开写。
3. 在本仓项目根用新全局 CLI 执行 `openlogos sync`，读回核对：本仓 `.claude/openlogos/bin/guard-check` 与全局安装包内随包 guard 模板逐字节一致（SHA-256 相同）；其余托管脚本与冻结值的差异逐项写入部署记录并说明来源。
4. 部署记录末尾写明 runlogos 提醒：「runlogos 需由用户授权后在其项目根执行 `openlogos sync`，才会获得新 guard」。随后经 `openlogos deploy-done` 受控落标，再按流程进入 smoke（SMOKE-core-226～SMOKE-core-230）。

### 本仓切换风险与应对

| 风险 | 影响与应对 |
|---|---|
| 新 guard 在本仓生效 | 本仓位于 git 工作树内，git 判据生效，逐段判定只影响非 git 回落路径；本仓日常命令不受影响。若引擎缺失导致回落，以安全命令开头的复合写入会被阻断，按提示拆成单独调用 |
| 本仓 verify 行为收紧 | 本仓 `pre_run_command` 失败时 verify 由「沿用旧结果」变为 FAIL `pre_run_failed`；这是本次要修的行为。遇到时按 `stderr_tail` 定位失败测试，不回退部署 |
| 本仓其它进行中提案 | 计划时 `logos/changes/` 下除本提案外只有 `archive/`；如实施时出现新的进行中提案，其 smoke 必要用例 skip 需补 `reason_code` 或补齐环境，不回退本次部署 |

### 失败处置与回滚边界

1. 发布前检查、构建、隔离矩阵或回滚演练任一失败：不安装全局、不 sync 本仓、不写 `DEPLOY_DONE`，输出失败点与修复建议；删除隔离 prefix 即可回滚隔离环境。
2. 已全局安装、本仓尚未 sync 时发现问题：用 `cli/rollback/miniidealab-openlogos-0.15.19.tgz` 执行 `npm install -g` 回装，新 shell 复核 `--version` 为 `0.15.19`。
3. 本仓已 sync 后发现问题：先按第 2 条回装全局；再在本仓用旧版 CLI 执行 `openlogos sync` 恢复托管 guard；回滚后读回 `.claude/openlogos/bin/` 下托管脚本的 SHA-256，与冻结值一致即完成。
4. 本次无数据迁移；`logos.config.json` 无新增必填字段，无需回退。已用候选版本写入的 `SPEC_MERGED`（含 `merge_baseline`）对旧版无害：旧版只读其既有字段。
5. 回滚不以手改托管资产或 asset-manifest 作为修复手段，也不以放宽 verify / smoke / guard 判定「让矩阵变绿」。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`；push 仍是 archive 之后的人类确认点。
- 不改写其他仓库（包括 runlogos）的任何文件，不在其项目根运行任何命令（含 `openlogos sync`）。
- 不在部署步骤中修改 `logos/logos.config.json`。

### 追溯

- 功能规格：§2.7、§2.75.1、§2.48.5、§2.84.3「增量修正路径的状态声明」、§2.69.4。
- 根规范：`spec/pretooluse-guard.md`「Bash 非 git 回落的复合命令逐段判定」；`spec/cli-json-output.md` §4.4、§4.5、§5.3、§5.4 与 merge / status 合同。
- 场景：S13 步骤 9 与 EX-9.1～EX-9.6；S19「smoke skip 统计口径」EX-19.7～EX-19.10；S09-F EX-9F.1、EX-9F.32～EX-9F.38；S09「已合并提案的增量修正时序」EX-9.37～EX-9.50；S11「已合并提案的增量修正只读投影」。
- 测试：见「构建与 Tarball 冻结」第 1 条；安装态 smoke：SMOKE-core-226～SMOKE-core-230。
- 通则：本文件「发布前检查通则：环境事实不入 verify 期断言」。
- 来源提案：verify-smoke-guard-fixes-0-15-20（决策 C01～C06）；merge-amend-merged-change（已归档）。

## OpenLogos 0.16.0 公开发布方案（npm / GitHub Release / 官网）

### 部署目标与授权边界

把 0.13.24 之后积累的全部能力作为 **0.16.0** 首次公开发布：用户执行 `npm install -g @miniidealab/openlogos` 时拿到的就是这一版，GitHub Release 与官网 `/releases` 同步展示同一版本。

- **目标环境（生产）**：
  - npm registry 公网包 `@miniidealab/openlogos`（`dist-tags.latest`）；
  - GitHub Release；
  - Cloudflare Pages 官网（`/releases`）。
- **目标环境（本地）**：本机 npm 全局，从 registry 切换到本次实际发布的版本。
- **发布链路**：沿用本文件 §一、§四、§十一 的 tag 驱动链路。推送 `v<V>` tag 后，`.github/workflows/publish.yml` 依次执行：
  1. `npm ci` → `npm test` → `npm run build`；
  2. 版本 / plugin / CHANGELOG 一致性校验，并提取 Release 正文；
  3. `npm pack` → `npm publish --provenance`；
  4. `gh release create --latest`；
  5. 官网 `generate:releases --strict` → build → 校验 latest 等于 tag；
  6. 检查 Cloudflare 凭据 → `wrangler pages deploy`。

  本方案**不修改** `publish.yml` 与 `ci.yml`。
- **授权来源**：用户 2026-10-08 与 2026-10-09 的决定（来源提案 `release-0-16-0` 决策 C01、C02、C07）——公开发布，版本号 0.16.0，CI 红灯与干净构建缺陷并入本提案修复。
- **人类确认点**：以下动作各自是独立的人类确认点，部署执行授权不自动覆盖它们；全自动 `--auto` 模式下按 standing 授权执行。
  - `git push origin master`
  - `git push origin v<V>`
  - 档 C 中用本机 Cloudflare 凭据执行的 `wrangler pages deploy`
  - 档 D 中的 `npm dist-tag` / `npm deprecate`

**实际发布版本 V**：初始为 `0.16.0`。如果按下文档 B2 前滚，V 改为前滚后的新 patch（如 `0.16.1`）。凡涉及安装、smoke、CHANGELOG 标题、英文摘要键、deprecate 与前滚目标的命令，一律以 V 为准；本节写成 `0.16.0` 的地方均是 V=0.16.0 时的取值。

**本方案不做的事**：
- 不发 1.0.0。
- 不补写 0.13.25～0.15.20 的逐版 CHANGELOG 条目。
- 不调整 npm `old` dist-tag。
- 不清理归档目录中误提交的 `rehearsal-prefix/node_modules`。
- 不改写其他仓库，包括 runlogos。

### 发布前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS。代码切片须已兑现以下各项：
   - lint 归零；
   - 官网非法文件名改名；
   - 删除根目录垃圾文件；
   - asset-manifest 与干净构建一致，`prepack` 先清空 `dist/`；
   - guard 对照测试去 git 历史依赖；
   - 升版到 V；
   - 写 CHANGELOG `## [V]` 聚合条目与英文摘要；
   - 新增公开发布 smoke runner。
2. **冻结公网与本地现状**，写入部署记录：
   - npm：`npm view @miniidealab/openlogos dist-tags --json`，计划时 `latest=0.13.24`、`old=0.9.8`；
   - git：`git rev-parse HEAD` 与 `origin/master`，以及超前提交数；
   - 本机全局：`command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`，计划时为 `0.15.20`；
   - 实际值在部署前重新读取，不在脚本中硬编码。
3. **本机回滚制品**：在 `$(npm prefix -g)/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，产出 `cli/rollback/miniidealab-openlogos-0.15.20.tgz`。
   - 解包后逐文件 SHA-256 与全局安装比对，0 差异；
   - 记录字节数与 SHA-256；
   - 禁止从工作树打包。
4. **版本身份**：升版只用 `node cli/scripts/bump-version.mjs <V>`。它一次写全 8 处身份载体与候选 / 回滚常量（候选为 V，回滚为 `0.15.20`），并由生成器重算 `cli/asset-manifest.json`；禁止手改 manifest（发布前检查通则第 4 条）。

### 推 tag 前的四道门（依次全过才可推 tag）

**官网构建环境前提（适用于门 ①、门 ②、档 C 补做与恢复演练）**：官网锁定 Astro 6（`website/package-lock.json`），要求 Node `>=22.12.0`。`publish.yml` 也在官网构建前把 Node 切到 `22.12.0`，并安装 Python 3 与 `fonttools`、`brotli`（字体子集化）。因此凡执行官网 `generate:releases` / `build` 的环境，都必须满足：Node `>=22.12.0`，且具备 Python 3 与 `fonttools`、`brotli`。CLI 的测试、构建与打包仍按 `publish.yml` 在 Node 20 执行。不满足前提时停止并如实报告，不得把不合格环境中的失败当作通过，也不得跳过官网步骤。

**门 ①：本地全绿。**
- `cd cli && npm run lint`：0 error。
- `npx tsc --noEmit`、`npm test`、`npm run build`：全绿。
- `cd website && npm ci && npm run build`：可构建（满足上述官网构建环境前提；记录 `node --version` 与 `python3 -c "import fontTools, brotli"` 结果）。

**门 ②：Linux 干净克隆预演。** 对同一个待发布提交执行 `git clone`（只含已跟踪文件），分两个容器阶段，按 `publish.yml` 同序复跑。两阶段使用同一提交号。

**阶段一：CLI，docker `node:20` 容器**
1. `cd cli && npm ci && npm test && npm run build`；
2. 版本一致性校验：`cli/package.json`、`plugin/.claude-plugin/plugin.json` 与 `CHANGELOG.md` 的 `## [V]` 条目一致，并按 `publish.yml` 同规则提取的 Release 正文非空；
3. `npm pack`，并核对包内文件清单：
   - 包内 `dist/**/*.js` 每一项在 `cli/src/` 下都有同名 `.ts` 源文件（不得夹带已删除源码的旧产物）；
   - 包内 asset-manifest 经 `validateAssetManifest` 自洽；
   - 随包 guard 模板 SHA-256 与 manifest 条目一致；
4. `npm run lint` 与 `npx tsc --noEmit`（`ci.yml` 口径）。

**阶段二：官网，docker `node:22.12.0` 容器**（与 `publish.yml` 官网步骤的 Node 版本一致）
5. 容器内安装 Python 3，并执行 `python3 -m pip install fonttools brotli`；
6. `cd website && npm ci && npm run build`。

如果无法使用 `node:22.12.0` 容器，可在宿主机补跑阶段二，但宿主机必须同样满足官网构建环境前提（Node `>=22.12.0`、Python 3、`fonttools`、`brotli`），并在部署记录写明改在宿主机执行的原因。

任一失败即不推送。预演证据写入部署记录，两阶段分别记录：容器镜像摘要（或宿主机说明）、`node --version`、同一提交号、各步退出码；阶段一另记 `npm pack` 文件清单与 SHA-256。

**门 ③：GitHub CI 双 job 全绿。** `git push origin master`（人类确认点）后，等待 `ci.yml` 的 `Lint & Test` 与 `Windows regression` 两个 job 都为 success；记录 run id。任一失败不推 tag。

**门 ④：发布凭据与恢复路径。**
- `gh secret list` 确认 `NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 均已配置（只查存在性，不读值）。`publish.yml` 在 npm publish **之后**才校验 Cloudflare 凭据，所以凭据缺失会直接落入档 C，必须前移检查。
- 完成下文「档 C 恢复演练」，证据写入部署记录。

### tag 驱动发布与监视

1. 在门 ③ 通过的同一提交上创建 annotated tag `v<V>` 并推送（人类确认点，不可逆）。
2. 用 `gh run watch` 监视 `publish.yml` 的本次 run，记录 run id 与各步结论。
3. **成功判据（二选一）**：
   - 原 run 全步骤 success；
   - 原 run 的 `Publish` 步骤 success 记录 + 档 C 受控补做的逐步证据。不得把补做后的状态描述为原 run 全绿。

   两种情况都必须满足下文 smoke（SMOKE-core-231～234 与复用用例）全部通过，且 npm、GitHub Release、官网三处同源于 V。

### 失败处置与回滚（按发布阶段分档）

全部遵循既有「tag 不复用」规则（`logos/logos-project.yaml` 标准发布流程 failure_diagnostics「禁止复用失败 tag」；本文件既有「tag 发布失败不复用失败 tag，修复后递增 patch 重发」）。**已推送的 tag 一律保留，不删除、不重打。**

各档以 registry 是否已有 V 为界，判据是 `npm view @miniidealab/openlogos@<V> version` 是否返回 E404。

| 档 | 时点 | 处置 |
|---|---|---|
| A | 推 tag 前任一门失败 | 不推 tag；修复后重走全部四道门 |
| B1 | 已推 `v<V>`、registry 无 V；失败属同一冻结提交上的外部瞬态（runner 网络、registry 5xx、Actions 基础设施等），无需改任何文件 | 只允许 `gh run rerun <run-id>` 重跑原 run（绑定原 SHA / ref）；重跑前再次确认 registry 无 V |
| B2 | 已推 `v<V>`、registry 无 V；修复需要改文件 | 保留失败 tag 与 run 诊断；修复后用 `bump-version.mjs` 递增 patch 作为新的 V。CHANGELOG 聚合条目标题、英文摘要键、smoke 与安装目标全部跟随新 V，并在该条目注明「v0.16.0 tag 发布失败，未发布到 npm」；重新通过四道门后推新 `v<V>` |
| C | registry 已有 V（Publish 成功），后续步骤失败 | 见下文「档 C 受控补做」，**禁止**重跑原 run 或其 job |
| D | 发布完成后发现严重缺陷 | 见下文「档 D 回退」 |

**档 C 受控补做。** `publish.yml` 只有一个 job，npm publish、Release 与官网部署都在其中，且没有「已发布即跳过」的条件；GitHub 重跑也只能从头执行该 job，会对同号再次 npm publish 并必然失败。因此：

1. **核对 registry 上 V 的身份**：
   - `npm view @miniidealab/openlogos@<V> version gitHead dist.integrity dist.attestations --json` 中 `version` 等于 V；
   - **来源提交以 provenance 为准**：读取 `dist.attestations.url` 指向的证明，其中 SLSA provenance（predicate `https://slsa.dev/provenance/v1`）的 `buildDefinition.resolvedDependencies[0]` 必须满足：`uri` 指向 `miniidealab/openlogos` 的 `refs/tags/v<V>`，`digest.gitCommit` 等于 `v<V>` 指向的提交。`publish.yml` 以 `npm publish <tarball>` 发布，registry 不写 `gitHead`（2026-10-10 演练实证：0.13.24 无 `gitHead`，provenance 的 `gitCommit` 与 tag 提交一致）；`gitHead` 存在时须同样等于该提交；
   - `npm pack @miniidealab/openlogos@<V>` 取得 registry tarball，记录 SHA-256。

   任一不符即停止，按档 D 处置。
2. 在 `v<V>` 提交的干净 checkout 中，按 `publish.yml` 同序补做缺失步骤：
   - **GitHub Release**：先 `gh release view v<V>`。
     - 不存在：用 `publish.yml` 同规则从 `CHANGELOG.md` 提取 `## [V]` 节作为正文，执行 `gh release create v<V> --title v<V> --notes-file <正文> --latest <registry tarball>`。
     - 已存在：只核对正文与附件；缺附件才 `gh release upload`，绝不重复 create。
   - **官网**（满足上文官网构建环境前提）：`cd website && npm ci && npm run generate:releases -- --strict && npm run build`，校验 `src/data/releases.json` 的 `latestVersion` 等于 V，再执行 `npx wrangler pages deploy dist --project-name openlogos --branch master`（用户本机 Cloudflare 凭据，人类确认点）。
     - `generate:releases` 读取 registry 的 `dist-tags`。npm 刚发布后可能有传播延迟，导致 `latestVersion` 不等于 V；此时等待后重试生成，不得手改 `releases.json`。
3. 档 C 的完成证据：原 run 的 Publish 成功记录 + 补做步骤的命令、退出码与产物摘要 + smoke 全部通过。

**档 D 回退**（npm 版本号一经发布不可复用，unpublish 后同号也不能再发，所以只能改指针与前滚）：

1. `npm dist-tag add @miniidealab/openlogos@0.13.24 latest`；
2. `npm deprecate @miniidealab/openlogos@<V> "<原因>"`；
3. `gh release edit v<V> --latest=false`；
4. Cloudflare Pages 控制台回滚到上一部署；
5. 本机全局回装 `cli/rollback/miniidealab-openlogos-0.15.20.tgz`；
6. 另立修复提案后前滚 V 的下一 patch。

### 档 C 恢复演练（推 tag 前，无副作用）

以已公开的 `0.13.24` 为对象，只执行读取与判支，不执行任何写操作：

1. **身份核对**：按上文档 C 第 1 步的判据核对 0.13.24——provenance 的 `resolvedDependencies[0]` 指向 `refs/tags/v0.13.24`，`digest.gitCommit` 等于 `v0.13.24` 指向的提交；`npm pack @miniidealab/openlogos@0.13.24` 取得 tarball，记录 SHA-256，随后删除。
2. **情形「Release 已存在、官网失败」**：`gh release view v0.13.24` 成功，判支结果为「跳过 create，只核对正文与附件」。
3. **情形「npm 已发布、Release 与官网都缺失」**：对一个确定不存在的 tag（如 `v0.0.0-drill`）执行 `gh release view`，失败即判支结果为「create」，但不执行 create。
4. **官网补做**：在满足官网构建环境前提的本地环境执行 `generate:releases -- --strict` 与 build，做到「校验 latestVersion 等于 registry `dist-tags.latest`」为止，不 deploy；演练后用 `git checkout -- website/src/data/releases.json` 丢弃生成变更。
5. 证据写入部署记录。演练证明恢复路径不会触发同号 npm publish，也不会重复 create Release。

### 发布后同步

1. 在满足官网构建环境前提的本地环境执行 `cd website && npm run generate:releases -- --strict`，更新 `website/src/data/releases.json`（`latestVersion` 等于 V），作为「同步官网发布资源」提交入库。推送该提交属于 `git push origin master` 人类确认点。
2. **本机全局切换**：
   - `npm install -g @miniidealab/openlogos@<V>`（从 registry 安装，不得安装未进入 registry 的版本号）；
   - 新 shell 复核：入口 realpath 在全局包目录内且非链接，`openlogos --version` 等于 V，包内 asset-manifest 版本等于 V 且自洽，全局包与 `npm pack @miniidealab/openlogos@<V>` 所得 tarball 逐文件一致；
   - 失败即回装 `cli/rollback/miniidealab-openlogos-0.15.20.tgz`。
3. 在本仓项目根用新全局 CLI 执行 `openlogos sync`，读回 `.claude/openlogos/bin/guard-check` 与全局包内随包模板逐字节一致。
4. 写部署记录 `logos/resources/verify/deployment-report.md`，分开记录：
   - 预演证据（门 ①②）；
   - CI 证据（门 ③）；
   - 凭据与演练证据（门 ④）；
   - 公网制品证据（publish run、registry 身份、Release、官网）；
   - 本机切换证据。

   末尾写明「runlogos 需由用户授权后自行 `openlogos sync` 才会获得新 guard」。之后经 `openlogos deploy-done` 受控落标，再进入 smoke（SMOKE-core-231～234 与复用的 SMOKE-core-01 / 02 / 04 / 07 / 08 / 15）。

### 数据与兼容

- 无数据迁移。CLI 无业务数据库。
- 从 0.13.24 升级的用户，在既有项目执行 `openlogos sync` 更新托管 guard / hook / Skill；该指引写入 CHANGELOG `## [V]` 聚合条目。
- 已用 0.13.x 写入的项目状态由各来源提案的兼容策略覆盖，本方案不新增兼容取舍。

### 追溯

- 来源提案：release-0-16-0（决策 C01～C07）。
- 本文件：§一、§四、§六、§十、§十一；「发布前检查通则：环境事实不入 verify 期断言」。
- 资源索引：`logos/logos-project.yaml` 标准发布流程 failure_diagnostics。
- smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.0 公开发布 smoke（SMOKE-core-231～234）」，并复用 SMOKE-core-01 / 02 / 04 / 07 / 08 / 15。

## OpenLogos 0.16.0 官网文档补齐发布检查

本提案 `website-docs-0-16-0` 把官网文档站（中英文）补齐到 0.16.0 的实际行为。改动只在 `website/` 源码与新增的 smoke runner，不改 CLI 运行时行为，不发 npm 包。按 §十五「仅部署官网文档」的口径，只走 `website_release_sync` 的构建与部署链路，不走 §一的 tag 驱动发布。

### 部署目标与授权边界

- **目标环境（生产）**：Cloudflare Pages 项目 `openlogos`，生产域名 `https://openlogos.ai`。
- **部署方式**（来源提案决策 C01）：在本机 `master` 工作树执行官网构建与部署，使用用户本机的 Cloudflare 凭据。
- **不做**（来源提案决策 C02）：不升版本号，不改 `CHANGELOG.md`，不打 tag，不执行 `npm publish` / `npm dist-tag`，不创建或编辑 GitHub Release。
- **人类确认点**：
  - 部署执行需要用户明确授权；
  - `git push master` 是独立的人类确认点，在 archive 之后再询问，部署授权不连带覆盖它；
  - 全自动 `--auto` 模式下按 standing 授权执行。

### 发布前检查

依次全部通过才可部署：

1. **页面齐备**：提案「变更范围」列出的修正页与新增页，中英文两份都已落盘，slug 一致，并在 `website/astro.config.mjs` 侧边栏登记。新增页包括：
   - CLI：`cli/slice`、`cli/change-lint`、`cli/lint-specs`、`cli/ignore-exempt`、`cli/impact`、`cli/feature`
   - 规格：`specs/zcode-plugin`、`specs/qoder-plugin`、`specs/workbuddy-plugin`、`specs/cursor-plugin`、`specs/pretooluse-guard`、`specs/test-slice-manifest`
   - Skill：`skills/brownfield-adopter`
   - 指南：`getting-started/upgrade-from-0-13`
2. **旧指引残留检索**：在项目根执行
   ```bash
   grep -rnE "MERGE_PROMPT|merge-apply|merge transaction|\.cursor/rules|Layer ?1|Layer ?3|Design-time Coverage|Acceptance Criteria Traceability|git checkout logos/resources" website/src/content website/src/pages
   ```
   每条命中只能属于两类允许保留的情况，否则视为未通过：
   - **历史迁移说明**：位于升级指南全文，或位于 `cli/sync`、`cli/merge` 页固定标题小节「从旧版迁移」（英文 "Migrating from earlier versions"）内，且写成「已移除 / 旧路径 → 新路径」的形式；
   - **同名不同义**：`pages/deep-dive/engineering-foundation.astro` 中的 `Layer 1` / `Layer 3`。

   本检索只覆盖 `website/src/content` 与 `website/src/pages` 源码。发布历史数据（`website/src/data/releases.json`、`release-summaries-en.mjs`）是带版本标识的历史记录，不在检索范围内，也不得为通过检查而删改。线上 `/releases` 页的历史摘要由 SMOKE-core-236 的「发布历史」例外按版本卡片边界处理。
3. **事实核对点**：提案「事实冲突取舍与旧指引残留检索」一节的 K1～K4 已逐条核实，官网写法与现行依据一致；写作中发现的新冲突已记入交付说明。
4. **构建与测试**：`cd website && npm ci && npm run build` 通过（含 releases 数据生成、字体抓取与子集化），`cd website && npm test` 全绿。
5. **发布动态不回退**：构建后 `website/src/data/releases.json` 的 `latestVersion` 仍为 `0.16.0`。生成脚本失败时会回退到已提交缓存，因此必须核对这个值，不得把旧版本当作 latest 部署出去。
6. **smoke runner 自测**：`scripts/smoke-website-docs-0-16-0.js` 以自测模式指向本地预览（`cd website && npm run preview`），对 SMOKE-core-235～238 与复用的 SMOKE-core-07 / 08 / 21 / 23 全部 pass。自测结果写独立账本，不进项目正式 smoke 账本。另需同时满足：
   - sitemap 与页面中的生产绝对 URL 已按 smoke 规格「URL 重定位」改写到预览 origin，evidence 的实际请求 URL 清单中没有任何一条去往 `https://openlogos.ai` 或其他 origin；
   - SMOKE-core-236 的判据对照夹具结果符合预期：带版本卡片的历史摘要含旧词判通过，当前操作页含旧指引判失败。
7. **记录回滚目标**：执行只读命令 `npx wrangler pages deployment list --project-name openlogos`，记下当前生产部署的 ID 与来源提交，作为回滚目标。它应是 v0.16.0 publish.yml 发布的那次部署。

### 部署执行

- 前提：当前分支为 `master`，工作树干净，待部署提交已包含本提案全部 `website/` 改动。
- 命令：
  ```bash
  cd website && npm run build && npx wrangler pages deploy dist --project-name openlogos --branch master
  ```
  这与 `npm run deploy` 等价。显式写出 `--branch master` 是为了和 `publish.yml` 一致，避免 wrangler 按当前 git 分支推断时落到预览环境。
- 记录 wrangler 输出的部署 URL 与部署 ID，以及部署对应的 git 提交号。

### 部署后检查

- 对生产域名 `https://openlogos.ai` 执行 smoke runner 正式模式，SMOKE-core-235～238 与复用的 SMOKE-core-07 / 08 / 21 / 23 全部 pass。
- 部署记录写入 `logos/resources/verify/deployment-report.md`，内容包括：
  - 部署 URL、部署 ID、提交号；
  - 回滚目标部署 ID；
  - 发布前检查第 2、4、5、6 项的结果摘要。

### 失败处置与回滚

- **部署前任一检查失败**：不部署，修复后重走全部发布前检查。不产生公网痕迹。
- **wrangler 部署失败**（凭据、网络、配额）：生产仍是原部署，不需要回滚。修复环境后重新执行部署命令。
- **部署成功但 smoke 失败，或发现内容错误**：
  1. 在 Cloudflare Pages 控制台把生产回滚到「发布前检查第 7 项」记录的部署；
  2. 修复 `website/` 源码后重走发布前检查并重新部署；
  3. 不涉及 npm、tag 或 GitHub Release。
- **回滚范围**：只影响官网静态内容。`releases.json` 数据随回滚的那次部署一起恢复，不手改。

### 数据与兼容

- 无数据库，无数据迁移。
- 文档 URL 只增不删，既有页面 slug 全部保留，外部链接不失效。
- CLI 包与 npm registry 不变；`/releases` 的 latest 仍为 0.16.0。

### 追溯

- 来源提案：website-docs-0-16-0（决策 C01 部署方式、C02 不发版且 push 单独确认）。
- 沿用：本文件 §四「官网部署」、§六「官网回滚」、§十一「官网发布动态构建策略」、§十五「仅部署官网文档」口径。
- smoke：`core-smoke-test-cases.md`「官网文档 0.16.0 补齐发布后 smoke（SMOKE-core-235～238）」。

## OpenLogos 0.16.1 发布方案（verify / smoke 沙箱复用，本地全局）

### 部署目标与授权边界

把 verify / smoke 沙箱复用与增量同步（来源提案 `verify-sandbox-reuse-0-16-1`，功能规格 §2.91）装进本机全局安装态。沙箱复用是 CLI 运行时行为，只有全局 `openlogos` 升级后才对用户的各项目（含 RunLogos）生效。

授权来源：用户 2026-10-13 裁定（本提案决策 C06：「然后生成新版本0.16.1，先发布本地全局吧」）。发布形态沿用 0.15.19 / 0.15.20 的本机全局安装（`npm install -g <tarball>`）。本方案**不含** `npm publish`、dist-tag、Git tag、GitHub Release、官网部署或 `git push`；merge、verify、部署执行、smoke、archive 仍按项目执行门。

本次不改托管 guard、hook 与 Skill，**不在本仓执行 `openlogos sync`**；**不改写其他仓库**（包括 runlogos），不在其项目根运行任何命令，也不修改其 `logos/logos.config.json`（如需把 runlogos 的 `sandbox_root` 移到外置盘或声明 `sandbox_cache_paths`，由用户另行决定）。

### 部署前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS。
2. **版本事实复核**：读取 `cli/package.json` 当前版本。计划时（2026-10-13）为 `0.16.0`，候选为下一 patch `0.16.1`。若实施前已有其他提案升版，候选改为「当时版本的下一 patch」、回滚版本改为「当时版本」，并在部署记录写明实际值。本节版本号是计划值，不是钉死值。
3. **冻结当前本机全局**：记录 `command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`。计划时为 `/opt/homebrew/bin/openlogos`、`0.16.0`（自 npm registry 安装）。实际值在部署前重新读取，不在测试或脚本中硬编码主机路径。
4. **先有回滚制品，再动版本号**：
   1. **来源**：在 `$(npm prefix -g)/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，产出 `cli/rollback/miniidealab-openlogos-0.16.0.tgz`。**禁止**从当前工作树打包。
   2. **内容身份**：解包后逐文件计算 SHA-256，与全局安装目录中同名文件比对，`dist/` 下全部文件必须一致；另确认包内 `dist/lib/sandbox.js` 不含 `openlogos-cli-sandbox-reuse-`。
   3. **旧行为验证**：在一次性隔离 prefix 中试装该制品：`--version` 为 `0.16.0`；对「复用增量」夹具（见下文隔离矩阵）`sandbox.reuse` 不出现。
   4. **记录**：来源安装路径、制品字节数与 SHA-256、内容比对结果与旧行为证据写入部署记录。第 1～3 项任一不满足即判发布前检查失败，不得进入升版。0.16.0 已发布到 npm registry，registry 包可作为第二回滚来源，但以本条冻结制品为准。

### 0.16.1 版本与制品身份

**经升版脚本一次完成**：执行 `node cli/scripts/bump-version.mjs 0.16.1`，由脚本一次更新 `cli/package.json` 与 lockfile 根包、全部随包 plugin manifest（以脚本 `VERSION_CARRIERS` 清单为准）、`cli/src/lib/local-release-candidate.ts` 的 `LOCAL_RELEASE_CANDIDATE_VERSION`（→ `0.16.1`）与 `LOCAL_RELEASE_ROLLBACK_VERSION`（→ `0.16.0`），并调用既有生成器重算 `cli/asset-manifest.json`。

本次 asset-manifest 预期变化只能由生成器写出：

| 资产 | 变化 |
|---|---|
| `dist/lib/sandbox.js`、`dist/lib/verify-config.js`、`dist/commands/verify.js`、`dist/commands/smoke.js`、`dist/index.js`、`dist/i18n.js` | hash 变化（沙箱复用、配置字段、`--fresh-sandbox`、文案） |
| payload `version` 与 `payloadHash` | 随升版重算 |

**禁止手改** `asset-manifest.json` 与派生 hash。任一身份载体残留旧版本即判失败（`UT-S19-46`）；manifest 自洽由 `UT-S19-49` 守。

在 `CHANGELOG.md` 既有位置补充 `0.16.1` 发布说明，不改既有条目：

- Added：verify / smoke 沙箱复用——每项目一份持久沙箱，按同步清单增量同步工作区（ctime 指纹 + 内容判定，保留 mtime），构建工具的增量编译跨运行生效；新增配置 `sandbox_reuse`（默认开启）、`sandbox_cache_paths`，新增参数 `--fresh-sandbox`，JSON `sandbox.reuse`。
- Changed：被强杀的 verify / smoke 不再在 `sandbox_root` 下每次累积一次性目录；非正常退出后新建工作区世代，旧世代列入 `sandbox.reuse.abandoned` 由用户确认后清理。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm test`，必须全绿，范围包括 UT-S13-89～UT-S13-100、ST-S13-25、UT-S19-57，以及 `UT-S19-46` / `UT-S19-49`；`npm run build` 通过。
2. 执行真实 `npm pack`，记录 tarball 路径、字节数与 SHA-256，并在部署记录中标为本次**唯一候选制品**。之后的隔离验证、全局安装与回滚演练都只用这个文件，不再重新打包。
3. 解包核对，证明制品带有本次行为，而不只是版本号变化：
   - CLI entry、`--version` 为候选版本，包内 asset-manifest 自洽；
   - 包内 `dist/lib/sandbox.js` 含 `openlogos-cli-sandbox-reuse-` 与 `sync-manifest.json`；`dist/index.js` 注册 `--fresh-sandbox`。

### 隔离 Prefix 行为矩阵

用 `mktemp -d` 建一次性 npm prefix，安装固定 tarball，从新 shell 或绝对入口执行。全部项目态与 `sandbox_root` 都在一次性临时目录内构造，**不得触碰本机全局 prefix、本仓活跃提案、本仓配置的沙箱根与用户其他仓库**。

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| 复用增量 | 临时项目按 ST-S13-25 夹具口径（模拟增量编译器 + `sandbox_cache_paths=["build-cache"]`）：候选连续执行 `openlogos verify --format json` 三次（中间改 1 个源文件），`stdout_tail` 依次含 `compiled=20` / `compiled=1` / `compiled=0`，`sandbox.reuse.state` 依次为 `created` / `reused` / `reused`，三次 `gate.result=="PASS"` |
| 等长改写 | 按 UT-S13-92 臂 ① 夹具：工作区等长改写并恢复 mtime 后，候选 verify 的命令输出为工作区新内容 |
| 回退与兜底 | `--fresh-sandbox` 后 `state=="fresh"` 且 `compiled=20`；`sandbox_reuse:false` 时 `state=="disabled"`、一次性目录运行后被删除；`sandbox_mode:off` 时不出现 `reuse` |
| smoke 共用 | 按 UT-S19-57 ①② 夹具：smoke 的 `reuse.dir` 与 verify 相同、`state=="reused"` |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径，`--version` 逐字一致 |
| 回滚演练 | 在隔离 prefix 用 `cli/rollback/miniidealab-openlogos-0.16.0.tgz` 回装（SHA-256 与冻结记录一致），`--version` 回到 `0.16.0`；「复用增量」夹具在回滚版本上不出现 `sandbox.reuse` 且三次均为 `compiled=20`（对照：证明差异确由候选引入） |

### 本机全局部署

隔离矩阵与回滚演练通过后，按以下顺序执行：

1. 用**同一** tarball 执行 `npm install -g <tarball>` 覆盖本机全局，在新 shell 中复核 entry realpath、`--version`、package.json、asset-manifest 全部同源于候选版本。
2. 写部署记录 `logos/resources/verify/deployment-report.md`：部署身份（版本、tarball 路径与 SHA-256、入口 realpath）；回滚入口（`cli/rollback/miniidealab-openlogos-0.16.0.tgz` 的路径与 SHA-256）；源码回归证据（`npm test`）与安装态证据（隔离矩阵与全局复核），两者分开写；末尾提示：已有项目无需修改配置即默认启用复用，编译型项目可按需声明 `sandbox_cache_paths`，被弃用世代需确认无进程使用后手动清理。
3. 经 `openlogos deploy-done` 受控落标，再按流程进入 smoke（SMOKE-core-239～SMOKE-core-241）。

### 本仓切换风险与应对

| 风险 | 影响与应对 |
|---|---|
| 本仓 verify / smoke 默认改为复用 | 本仓配置 `sandbox_mode=auto`、`sandbox_root=/Volumes/BuildWork/openlogos-sandbox`，升级后首次运行创建持久项目目录（一次全量复制），之后增量同步。外置盘未挂载时与升级前一样按「无法创建沙箱」降级 |
| 持久目录占用磁盘 | 每个项目常驻一份工作区副本；被强杀后另留一份被弃用世代，需用户确认后手动清理。需要回到一次性行为时配置 `sandbox_reuse:false`（修改 `logos/logos.config.json` 需按项目规则由用户执行） |
| 本仓其它进行中提案 | 计划时 `logos/changes/` 下除本提案外只有 `archive/`；复用不改变门禁判据，不影响其他提案的 verify 结论 |

### 失败处置与回滚边界

1. 发布前检查、构建、隔离矩阵或回滚演练任一失败：不安装全局、不写 `DEPLOY_DONE`，输出失败点与修复建议；删除隔离 prefix 即可回滚隔离环境。
2. 已全局安装后发现问题：用 `cli/rollback/miniidealab-openlogos-0.16.0.tgz` 执行 `npm install -g` 回装，新 shell 复核 `--version` 为 `0.16.0`。
3. 本次无数据迁移；`logos.config.json` 无新增必填字段，无需回退。回装 0.16.0 后，`sandbox_root` 下遗留的持久项目目录不被旧版读取，可由用户确认后手动删除。
4. 回滚不以手改 asset-manifest 作为修复手段，也不以放宽 verify / smoke 判定「让矩阵变绿」。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`；push 仍是 archive 之后的人类确认点。
- 不在本仓执行 `openlogos sync`；不改写其他仓库（包括 runlogos）的任何文件，不在其项目根运行任何命令。
- 不在部署步骤中修改 `logos/logos.config.json`。

### 追溯

- 功能规格：§2.91、§2.9。
- 根规范：`spec/cli-json-output.md`「verify / smoke `sandbox.reuse` 沙箱复用字段」；`spec/test-results.md`「沙箱复用配置」。
- 场景：S13「S13 沙箱复用与增量同步时序」EX-3.5～EX-3.12；S19「smoke 沙箱复用」。
- 测试：见「构建与 Tarball 冻结」第 1 条；安装态 smoke：SMOKE-core-239～SMOKE-core-241。
- 通则：本文件「发布前检查通则：环境事实不入 verify 期断言」。
- 来源提案：verify-sandbox-reuse-0-16-1（决策 C01～C06）。

## OpenLogos 0.16.1 公开发布方案（npm / GitHub Release / 官网）

### 部署目标与授权边界

把已在本机全局验收的 **0.16.1**（核心能力：verify / smoke 沙箱复用，来源提案 `verify-sandbox-reuse-0-16-1`）公开发布：用户执行 `npm install -g @miniidealab/openlogos` 时拿到这一版，GitHub Release 与官网 `/releases` 同步展示同一版本。

- **目标环境（生产）**：npm registry 公网包 `@miniidealab/openlogos`（`dist-tags.latest`）；GitHub Release；Cloudflare Pages 官网（`/releases`）。
- **目标环境（本地）**：本机 npm 全局，从本地构建的 0.16.1 切换为 registry 上实际发布的版本。
- **发布链路**：与「OpenLogos 0.16.0 公开发布方案」相同——推送 `v<V>` tag 后由 `.github/workflows/publish.yml` 依次执行测试构建、版本与 CHANGELOG 一致性校验并提取 Release 正文、`npm pack` → `npm publish --provenance`、`gh release create --latest`、官网 `generate:releases --strict` → build → 校验 latest → `wrangler pages deploy`。本方案**不修改** `publish.yml` 与 `ci.yml`。
- **授权来源**：用户 2026-10-13「请帮我正式发布到github/官网/npm」（来源提案 `release-0-16-1` 决策 C01）。
- **人类确认点**（部署执行授权不自动覆盖；全自动 `--auto` 模式下按 standing 授权执行）：`git push origin master`；`git push origin v<V>`；档 C 中用本机 Cloudflare 凭据执行的 `wrangler pages deploy`；档 D 中的 `npm dist-tag` / `npm deprecate`。

**实际发布版本 V**：初始为 `0.16.1`。按下文档 B2 前滚时，V 改为前滚后的新 patch（如 `0.16.2`）。凡涉及安装、smoke、CHANGELOG 标题、英文摘要键、deprecate 与前滚目标的命令，一律以 V 为准；本节写成 `0.16.1` 的地方均是 V=0.16.1 时的取值。**回滚目标**为已公开的 `0.16.0`。

**本方案不做的事**：不再升版（全部版本载体已在 `verify-sandbox-reuse-0-16-1` 中升到 0.16.1）；不调整 npm `old` dist-tag；不改写其他仓库（包括 runlogos）。

### 发布前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS。代码切片须已兑现：CHANGELOG `## [0.16.1]` 改为公开发布说明（去掉「本机全局发布（未发布到 npm）」、补「从 0.16.0 升级」指引、日期为实际发布日）；`website/src/data/release-summaries-en.mjs` 新增 `'0.16.1'` 英文摘要；新增 `scripts/smoke-public-release-0-16-1.js`。
2. **冻结公网与本地现状**，写入部署记录（实际值在部署前重新读取，不在脚本中硬编码）：
   - npm：`npm view @miniidealab/openlogos dist-tags --json`，计划时 `latest=0.16.0`、`old=0.9.8`；
   - git：`git rev-parse HEAD` 与 `origin/master`，以及超前提交数（计划时超前 2 个：`3858fce` 归档、`bf61f6f` sync 托管产物，另加本提案的提交）；
   - 本机全局：`command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`，计划时为本地构建的 `0.16.1`。
3. **本机回滚制品**：沿用已冻结的 `cli/rollback/miniidealab-openlogos-0.16.0.tgz`（SHA-256 `2aa52d6e7327d52df2a9765e52f1b59fd6193741249450d2f65b88b0b443480b`，来源为 0.16.0 全局安装目录，见部署记录「verify-sandbox-reuse-0-16-1」第三节）。部署前复核文件存在且 SHA-256 一致；不一致即停止。
4. **版本身份复核**：`cli/package.json`、lockfile 根包、`cli/asset-manifest.json`、5 份 plugin manifest 与 `local-release-candidate.ts` 候选常量均为 V；若需前滚（档 B2），只用 `node cli/scripts/bump-version.mjs <V>`，禁止手改 manifest。

### 推 tag 前的四道门（依次全过才可推 tag）

**官网构建环境前提**：与「OpenLogos 0.16.0 公开发布方案」相同——凡执行官网 `generate:releases` / `build` 的环境须 Node `>=22.12.0`，并具备 Python 3 与 `fonttools`、`brotli`；CLI 测试、构建与打包按 `publish.yml` 在 Node 20 执行。不满足前提时停止并如实报告，不得跳过官网步骤。

**门 ①：本地全绿。** `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build` 全绿；`cd website && npm ci && npm run build` 可构建（记录 `node --version` 与 `python3 -c "import fontTools, brotli"` 结果）。

**门 ②：Linux 干净克隆预演。** 对同一待发布提交 `git clone`（只含已跟踪文件），分两个容器阶段按 `publish.yml` 同序复跑，两阶段使用同一提交号：

- 阶段一（docker `node:20`）：`cd cli && npm ci && npm test && npm run build`；版本一致性校验（`cli/package.json`、`plugin/.claude-plugin/plugin.json` 与 `CHANGELOG.md` 的 `## [V]` 一致，按 `publish.yml` 同规则提取的 Release 正文非空且不含「未发布到 npm」）；`npm pack` 并核对包内 `dist/**/*.js` 均有同名 `cli/src/**/*.ts` 源文件、asset-manifest 经 `validateAssetManifest` 自洽、包内含 `dist/lib/sandbox-reuse.js`；`npm run lint` 与 `npx tsc --noEmit`。
- 阶段二（docker `node:22.12.0`）：安装 Python 3 与 `fonttools`、`brotli`；`cd website && npm ci && npm run build`。无法使用该容器时可在满足前提的宿主机补跑，并在部署记录写明原因。

本次需特别关注沙箱复用测试在 Linux 上的行为：`cli/test/s13-sandbox-reuse.test.ts` / `s19-sandbox-reuse.test.ts` 在 Linux 走 `/proc/<pid>/environ` 运行标记扫描，容器内若不具备该能力应按既有 `skipIf` 跳过而非失败。任一失败即不推送。预演证据写入部署记录（镜像摘要或宿主机说明、`node --version`、提交号、各步退出码；阶段一另记 `npm pack` 文件清单与 SHA-256）。

**门 ③：GitHub CI 双 job 全绿。** `git push origin master`（人类确认点）后，等待 `ci.yml` 的 `Lint & Test` 与 `Windows regression` 两个 job 均为 success，记录 run id。任一失败不推 tag。

**门 ④：发布凭据。** `gh secret list` 确认 `NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 均已配置（只查存在性，不读值）。档 C 恢复路径已在 0.16.0 发布中演练并实际执行过（部署记录「release-0-16-0」第十一节），本次不重复演练；如 0.16.0 之后 `publish.yml` 有改动，则须按 0.16.0 方案「档 C 恢复演练」重做。

### tag 驱动发布与监视

1. 在门 ③ 通过的同一提交上创建 annotated tag `v<V>` 并推送（人类确认点，不可逆）。
2. 用 `gh run watch` 监视 `publish.yml` 的本次 run，记录 run id 与各步结论。
3. **成功判据（二选一）**：原 run 全步骤 success；或原 run 的 `Publish` 步骤 success 记录 + 档 C 受控补做的逐步证据（不得把补做后的状态描述为原 run 全绿）。两种情况都必须满足下文 smoke（SMOKE-core-242～245 与复用用例）全部通过，且 npm、GitHub Release、官网三处同源于 V。

### 失败处置与回滚（按发布阶段分档）

沿用「OpenLogos 0.16.0 公开发布方案」的分档与判据（registry 是否已有 V 以 `npm view @miniidealab/openlogos@<V> version` 是否返回 E404 为准；已推送的 tag 一律保留，不删除、不重打），差异仅在版本与回滚目标：

| 档 | 时点 | 处置 |
|---|---|---|
| A | 推 tag 前任一门失败 | 不推 tag；修复后重走全部四道门 |
| B1 | 已推 `v<V>`、registry 无 V；同一冻结提交上的外部瞬态失败 | 只允许 `gh run rerun <run-id>`；重跑前再次确认 registry 无 V |
| B2 | 已推 `v<V>`、registry 无 V；修复需要改文件 | 保留失败 tag；`bump-version.mjs` 递增 patch 作为新 V，CHANGELOG 节标题、英文摘要键、smoke 与安装目标跟随新 V，并在该节注明「v0.16.1 tag 发布失败，未发布到 npm」；重新通过四道门后推新 tag |
| C | registry 已有 V，后续步骤失败 | 按 0.16.0 方案「档 C 受控补做」执行：先以 provenance 核对 registry 身份（`resolvedDependencies[0]` 指向 `refs/tags/v<V>`，`digest.gitCommit` 等于 tag 提交）并取得 registry tarball；Release 先 view 后 create / upload；官网 `npm ci` → `generate:releases -- --strict` → build → 校验 latest=V → `wrangler pages deploy`（人类确认点）。**禁止**重跑原 run 或其 job |
| D | 发布完成后发现严重缺陷 | `npm dist-tag add @miniidealab/openlogos@0.16.0 latest`；`npm deprecate @miniidealab/openlogos@<V> "<原因>"`；`gh release edit v<V> --latest=false`；Cloudflare Pages 控制台回滚到上一部署；本机全局回装 `cli/rollback/miniidealab-openlogos-0.16.0.tgz`（绝对路径）；另立修复提案后前滚下一 patch |

### 发布后同步

1. 在满足官网构建环境前提的本地环境执行 `cd website && npm run generate:releases -- --strict`，更新 `website/src/data/releases.json`（`latestVersion` 等于 V），作为「同步官网发布资源」提交入库；推送该提交属于 `git push origin master` 人类确认点。registry 刚发布后若 `latestVersion` 尚未等于 V，等待后重试生成，不得手改。
2. **本机全局切换**：`npm install -g @miniidealab/openlogos@<V>`（从 registry 安装，不得安装未进入 registry 的版本号）。新 shell 复核：入口 realpath 在全局包目录内且非链接；`openlogos --version` 等于 V；包内 asset-manifest 版本等于 V 且自洽；全局包与 `npm pack @miniidealab/openlogos@<V>` 所得 tarball 逐文件一致。失败即以绝对路径回装 `cli/rollback/miniidealab-openlogos-0.16.0.tgz`。
3. 本次 guard / hook / Skill 托管资产相对已安装的本地 0.16.1 无变化，不在本仓执行 `openlogos sync`；如复核发现随包 guard 模板与本仓托管副本 SHA-256 不一致，再执行 sync 并读回核对。
4. 写部署记录 `logos/resources/verify/deployment-report.md` 新一节，开头给出供 smoke runner 读取的两行：`public_release_version: <V>` 与 `public_release_commit: <tag 提交完整 SHA>`；正文分开记录预演证据（门 ①②）、CI 证据（门 ③）、凭据证据（门 ④）、公网制品证据（publish run、registry 身份与 tarball SHA-256、Release、官网）与本机切换证据。之后经 `openlogos deploy-done` 受控落标，再进入 smoke。

### 数据与兼容

- 无数据迁移。
- 从 0.16.0 升级的用户：更新全局 CLI 即可；沙箱复用默认开启，既有项目无需改配置，编译型项目可按需声明 `sandbox_cache_paths`；在 Seatbelt 等嵌套沙箱内复用自动退回一次性沙箱。该说明写入 CHANGELOG `## [V]`。

### 追溯

- 来源提案：release-0-16-1（决策 C01～C05）；能力来源 verify-sandbox-reuse-0-16-1。
- 本文件：「OpenLogos 0.16.0 公开发布方案（npm / GitHub Release / 官网）」（链路、官网构建环境前提、档 C 受控补做细则）；「发布前检查通则：环境事实不入 verify 期断言」。
- smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.1 公开发布 smoke（SMOKE-core-242～245）」，并复用 SMOKE-core-01 / 02 / 04 / 07 / 08 / 15。

## OpenLogos 0.16.2 公开发布方案（npm / GitHub Release / 官网）

### 部署目标与授权边界

把 verify / smoke 沙箱复用（来源提案 `verify-sandbox-reuse-0-16-1`，功能规格 §2.91）与它在 Linux 上的存活检查修复（来源提案 `fix-sandbox-reuse-linux-liveness`，功能规格 §2.92）作为 **0.16.2** 公开发布：用户执行 `npm install -g @miniidealab/openlogos` 时拿到这一版，GitHub Release 与官网 `/releases` 同步展示同一版本。

- **目标环境（生产）**：npm registry 公网包 `@miniidealab/openlogos`（`dist-tags.latest`）；GitHub Release；Cloudflare Pages 官网（`/releases`）。
- **目标环境（本地）**：本机 npm 全局，从本地构建的 0.16.1（修复前构建）切换为 registry 上实际发布的版本。
- **发布链路**：与「OpenLogos 0.16.0 公开发布方案」相同——推送 `v<V>` tag 后由 `.github/workflows/publish.yml` 依次执行测试构建、版本与 CHANGELOG 一致性校验并提取 Release 正文、`npm pack` → `npm publish --provenance`、`gh release create --latest`、官网 `generate:releases --strict` → build → 校验 latest → `wrangler pages deploy`。本方案**不修改** `publish.yml` 与 `ci.yml`。
- **授权来源**：用户 2026-10-13「请帮我正式发布到github/官网/npm」与「好了,现在可以打包0.16.2了,打包后正式发吧,走一个提案吧」（来源提案 `release-0-16-2` 决策 C01、C02）。
- **人类确认点**（部署执行授权不自动覆盖；全自动 `--auto` 模式下按 standing 授权执行）：`git push origin master`；`git push origin v<V>`；档 C 中用本机 Cloudflare 凭据执行的 `wrangler pages deploy`；档 D 中的 `npm dist-tag` / `npm deprecate`。

**实际发布版本 V**：初始为 `0.16.2`。按下文档 B2 前滚时，V 改为前滚后的新 patch（如 `0.16.3`）。凡涉及安装、smoke、CHANGELOG 标题、英文摘要键、deprecate 与前滚目标的命令，一律以 V 为准；本节写成 `0.16.2` 的地方均是 V=0.16.2 时的取值。**回滚目标**为已公开的 `0.16.0`。

**与 0.16.1 公开发布方案的关系**：「OpenLogos 0.16.1 公开发布方案（npm / GitHub Release / 官网）」已随 `release-0-16-1` 撤销，**不再执行**。它在门 ② 阶段一失败（Linux 上同用户不可转储进程使每次释放都写 `tainted`，见部署记录「release-0-16-1」第三节），`v0.16.1` tag 从未推送，0.16.1 从未进入 npm。该节保留为可追溯记录，本节不改写它；0.16.1 原号不再公开（本机全局已装的 0.16.1 是修复前构建，原号公开会出现同号不同字节）。跳过 0.16.1 不违反 tag 不复用规则。

**本方案不做的事**：不调整 npm `old` dist-tag；不删除或改写 0.16.1 的部署方案节、smoke 用例节与 runner；不改写其他仓库（包括 runlogos）。

### 发布前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS。代码切片须已兑现：
   - `node cli/scripts/bump-version.mjs 0.16.2` 升版：`cli/package.json`、lockfile 根包、5 份 plugin manifest 与 `cli/src/lib/local-release-candidate.ts` 候选 / 回滚常量（候选为 V，回滚为 `0.16.0`），由生成器重算 `cli/asset-manifest.json`；禁止手改 manifest（发布前检查通则第 4 条）；
   - CHANGELOG 新增 `## [0.16.2]` 公开发布条目：面向从 0.16.0 升级的用户，涵盖沙箱复用与 Linux 存活检查修复，含「从 0.16.0 升级」指引，日期为实际发布日，正文不含「未发布到 npm」；
   - CHANGELOG `## [0.16.1]` 恢复为本机全局发布说明，注明未发布到 npm、内容并入 0.16.2，去掉面向 npm 用户的升级指引；其他版本条目逐字不改；
   - `website/src/data/release-summaries-en.mjs` 新增 `'0.16.2'` 英文摘要，删除从未公开的 `'0.16.1'` 条目；
   - 新增 `scripts/smoke-public-release-0-16-2.js`（覆盖 SMOKE-core-246～250）；`scripts/smoke-public-release-0-16-1.js` 不改。
2. **冻结公网与本地现状**，写入部署记录（实际值在部署前重新读取，不在脚本中硬编码）：
   - npm：`npm view @miniidealab/openlogos dist-tags --json`，计划时 `latest=0.16.0`、`old=0.9.8`；并确认 `npm view @miniidealab/openlogos@0.16.1 version` 与 `@0.16.2 version` 均返回 E404；
   - git：`git rev-parse HEAD` 与 `origin/master`，以及超前提交数（计划时超前 6 个：`3858fce`～`01d5d33`，另加本提案的提交）；`git ls-remote --tags origin 'v0.16.*'` 只含 `v0.16.0`；
   - 本机全局：`command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`，计划时为本地构建的 `0.16.1`。
3. **本机回滚制品**：沿用已冻结的 `cli/rollback/miniidealab-openlogos-0.16.0.tgz`（SHA-256 `2aa52d6e7327d52df2a9765e52f1b59fd6193741249450d2f65b88b0b443480b`，来源为 0.16.0 全局安装目录，见部署记录「verify-sandbox-reuse-0-16-1」第三节）。部署前复核文件存在且 SHA-256 一致；不一致即停止。
4. **版本身份复核**：`cli/package.json`、lockfile 根包、`cli/asset-manifest.json`、5 份 plugin manifest 与 `local-release-candidate.ts` 候选常量均为 V；若需前滚（档 B2），只用 `node cli/scripts/bump-version.mjs <V>`。

### 推 tag 前的四道门（依次全过才可推 tag）

**官网构建环境前提**：与「OpenLogos 0.16.0 公开发布方案」相同——凡执行官网 `generate:releases` / `build` 的环境须 Node `>=22.12.0`，并具备 Python 3 与 `fonttools`、`brotli`；CLI 测试、构建与打包按 `publish.yml` 在 Node 20 执行。不满足前提时停止并如实报告，不得跳过官网步骤。

**门 ①：本地全绿。** `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build` 全绿；`cd website && npm ci && npm run build` 可构建（记录 `node --version` 与 `python3 -c "import fontTools, brotli"` 结果）。

**门 ②：Linux 干净克隆预演。** 对同一待发布提交 `git clone`（只含已跟踪文件），分两个容器阶段按 `publish.yml` 同序复跑，两阶段使用同一提交号。

- **阶段一（docker `node:20`）**：
  - 容器环境：以**非 root 用户**执行全部步骤；容器内具备 `sqlite3` 与 `cc`（C 编译器）。这是沙箱复用 Linux 用例的能力前提——ST-S13-26 要求 Linux、非 root 且有 `cc`，复用类用例要求存活检查能力可用。缺任一项即停止并补齐环境，不得以「用例被 skip」通过本门。
  - 步骤：
    1. `cd cli && npm ci && npm test && npm run build`；
    2. 版本一致性校验：`cli/package.json`、`plugin/.claude-plugin/plugin.json` 与 `CHANGELOG.md` 的 `## [V]` 一致，按 `publish.yml` 同规则提取的 Release 正文非空且不含「未发布到 npm」；
    3. `npm pack` 并核对：包内 `dist/**/*.js` 均有同名 `cli/src/**/*.ts` 源文件；asset-manifest 经 `validateAssetManifest` 自洽；包内含 `dist/lib/sandbox-reuse.js`，且其中含 `command_started_uptime`（Linux 修复进入构建产物）；
    4. `npm run lint` 与 `npx tsc --noEmit`（`ci.yml` 口径）。
  - **沙箱复用用例必须实际执行**：以克隆内 OpenLogos reporter 写出的 `logos/resources/verify/test-results.jsonl` 为准，UT-S13-89～UT-S13-102、ST-S13-25、ST-S13-26、UT-S19-57 每个 ID 都有记录且 `status` 为 `pass`。任一缺记录、为 `skip` 或 `fail` 即门 ② 失败——本次修复只在 Linux 生效，能力探测导致的 skip 不能证明修复有效。
- **阶段二（docker `node:22.12.0`）**：安装 Python 3 与 `fonttools`、`brotli`；`cd website && npm ci && npm run build`。无法使用该容器时可在满足前提的宿主机补跑，并在部署记录写明原因。

任一失败即不推送。预演证据写入部署记录：两阶段的镜像摘要（或宿主机说明）、执行用户 uid、`node --version`、提交号、各步退出码；阶段一另记 `sqlite3 --version` 与 `cc --version`、`npm pack` 文件清单与 SHA-256、上述沙箱复用用例 ID 的 reporter 记录摘录，以及全量用例中 `skip` 记录的 ID 清单。

**门 ③：GitHub CI 双 job 全绿。** `git push origin master`（人类确认点）后，等待 `ci.yml` 的 `Lint & Test` 与 `Windows regression` 两个 job 均为 success，记录 run id。任一失败不推 tag。与本次改动无关的已知偶发超时（如全量负载下 10 秒用例超时），可对同一提交重跑一次 CI 并在部署记录写明；沙箱复用相关用例失败一律停止发布，另立修复提案。

**门 ④：发布凭据。** 用有 secrets 读取权限的账号（`miniidealab`）执行 `gh secret list`，确认 `NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 均已配置（只查存在性，不读值）。档 C 恢复路径已在 0.16.0 发布中演练并实际执行过（部署记录「release-0-16-0」第十一节），本次不重复演练；若 `git log v0.16.0..HEAD -- .github/workflows/publish.yml` 非空（0.16.0 之后 `publish.yml` 有改动），则须按 0.16.0 方案「档 C 恢复演练」重做。

### tag 驱动发布与监视

1. 在门 ③ 通过的同一提交上创建 annotated tag `v<V>` 并推送（人类确认点，不可逆）。
2. 用 `gh run watch` 监视 `publish.yml` 的本次 run，记录 run id 与各步结论。
3. **成功判据（二选一）**：原 run 全步骤 success；或原 run 的 `Publish` 步骤 success 记录 + 档 C 受控补做的逐步证据（不得把补做后的状态描述为原 run 全绿）。两种情况都必须满足下文 smoke（SMOKE-core-246～250 与复用用例）全部通过，且 npm、GitHub Release、官网三处同源于 V。

### 失败处置与回滚（按发布阶段分档）

沿用「OpenLogos 0.16.0 公开发布方案」的分档与判据（registry 是否已有 V 以 `npm view @miniidealab/openlogos@<V> version` 是否返回 E404 为准；已推送的 tag 一律保留，不删除、不重打），差异仅在版本与回滚目标：

| 档 | 时点 | 处置 |
|---|---|---|
| A | 推 tag 前任一门失败 | 不推 tag；修复后重走全部四道门。需要改代码的修复另立提案，本提案停在部署前 |
| B1 | 已推 `v<V>`、registry 无 V；同一冻结提交上的外部瞬态失败 | 只允许 `gh run rerun <run-id>`；重跑前再次确认 registry 无 V |
| B2 | 已推 `v<V>`、registry 无 V；修复需要改文件 | 保留失败 tag；`bump-version.mjs` 递增 patch 作为新 V（0.16.2 失败时为 `0.16.3`），CHANGELOG 节标题、英文摘要键、smoke 与安装目标跟随新 V，并在 `## [0.16.2]` 节注明「v0.16.2 tag 发布失败，未发布到 npm」；重新通过四道门后推新 tag |
| C | registry 已有 V，后续步骤失败 | 按 0.16.0 方案「档 C 受控补做」执行：先以 provenance 核对 registry 身份（`resolvedDependencies[0]` 指向 `refs/tags/v<V>`，`digest.gitCommit` 等于 tag 提交）并取得 registry tarball；Release 先 view 后 create / upload；官网 `npm ci` → `generate:releases -- --strict` → build → 校验 latest=V → `wrangler pages deploy`（人类确认点）。**禁止**重跑原 run 或其 job |
| D | 发布完成后发现严重缺陷 | `npm dist-tag add @miniidealab/openlogos@0.16.0 latest`；`npm deprecate @miniidealab/openlogos@<V> "<原因>"`；`gh release edit v<V> --latest=false`；Cloudflare Pages 控制台回滚到上一部署；本机全局回装 `cli/rollback/miniidealab-openlogos-0.16.0.tgz`（绝对路径）；另立修复提案后前滚下一 patch |

### 发布后同步

1. 在满足官网构建环境前提的本地环境执行 `cd website && npm run generate:releases -- --strict`，更新 `website/src/data/releases.json`（`latestVersion` 等于 V），作为「同步官网发布资源」提交入库；推送该提交属于 `git push origin master` 人类确认点。registry 刚发布后若 `latestVersion` 尚未等于 V，等待后重试生成，不得手改。
2. **本机全局切换**：`npm install -g @miniidealab/openlogos@<V>`（从 registry 安装，不得安装未进入 registry 的版本号）。新 shell 复核：入口 realpath 在全局包目录内且非链接；`openlogos --version` 等于 V；包内 asset-manifest 版本等于 V 且自洽；全局包与 `npm pack @miniidealab/openlogos@<V>` 所得 tarball 逐文件一致。失败即以绝对路径回装 `cli/rollback/miniidealab-openlogos-0.16.0.tgz`。
3. 复核随包 guard 模板与本仓托管副本 `.claude/openlogos/bin/guard-check` 的 SHA-256：一致则不在本仓执行 `openlogos sync`；不一致时执行 sync 并读回核对。
4. 写部署记录 `logos/resources/verify/deployment-report.md` 新一节，标题行形如 `# 部署报告：release-0-16-2 / OpenLogos <V> 公开发布（<日期>）`，节首给出供 smoke runner 读取的两行：`public_release_version: <V>` 与 `public_release_commit: <tag 提交完整 SHA>`。正文分开记录：
   - 冻结事实（含 0.16.0 回滚制品 SHA-256 复核）；
   - 预演证据（门 ①②，含沙箱复用用例实际执行记录）；
   - CI 证据（门 ③）；
   - 凭据证据（门 ④）；
   - 公网制品证据（publish run、registry 身份与 tarball SHA-256、Release、官网）；
   - 本机切换证据。

   末尾写明「runlogos 需由用户授权后自行升级全局 CLI 才会获得 Linux 修复」。之后经 `openlogos deploy-done` 受控落标，再进入 smoke。

### 数据与兼容

- 无数据迁移。持久沙箱的释放记录新增 `command_started_uptime` 字段（仅 Linux 写入）；旧版写入、缺该字段的记录按 §2.92.4 保守处理，只影响旧记录对应的那一轮复查，下一次释放即写入新字段。
- 从 0.16.0 升级的用户：更新全局 CLI 即可；沙箱复用默认开启，既有项目无需改配置，编译型项目可按需声明 `sandbox_cache_paths`；在 Seatbelt 等嵌套沙箱内复用自动退回一次性沙箱；Linux 上存在 Electron 沙箱渲染进程等不可转储进程时复用照常生效。该说明写入 CHANGELOG `## [V]`。
- 本机曾装过本地 0.16.1 的环境：升级到 V 后无需额外处理；0.16.1 写入的旧释放记录按上条保守处理。

### 追溯

- 来源提案：release-0-16-2（决策 C01～C07）；能力来源 verify-sandbox-reuse-0-16-1（功能规格 §2.91）与 fix-sandbox-reuse-linux-liveness（功能规格 §2.92）；已撤销的发布尝试 release-0-16-1。
- 本文件：「OpenLogos 0.16.0 公开发布方案（npm / GitHub Release / 官网）」（链路、官网构建环境前提、档 C 受控补做细则与恢复演练）；「OpenLogos 0.16.1 公开发布方案（npm / GitHub Release / 官网）」（已撤销，四道门结构沿用）；「发布前检查通则：环境事实不入 verify 期断言」。
- 资源索引：`logos/logos-project.yaml` 标准发布流程 failure_diagnostics（禁止复用失败 tag）。
- 测试：门 ② 的沙箱复用用例 UT-S13-89～UT-S13-102、ST-S13-25、ST-S13-26（`core-S13-test-cases.md`）与 UT-S19-57（`core-S19-test-cases.md`）。
- smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.2 公开发布 smoke（SMOKE-core-246～250）」，并复用 SMOKE-core-01 / 02 / 04 / 07 / 08 / 15。

## OpenLogos 0.16.3 发布方案（环境登记表与评审缺口修复，本地全局）

### 部署目标与授权边界

把环境登记表与部署账本（来源提案 `environment-registry`，功能规格 §2.93）连同本提案对它的复核修复（来源提案 `fix-environment-registry-review-gaps`，决策 C01～C04）装进本机全局安装态。两者都是 CLI 运行时行为：`env` 命令、`deploy-done --env/--ref`、`smoke --env` 的环境证据与账本、`status` 的 `environments` 视图，只有全局 `openlogos` 升级后才对用户的各项目（含 RunLogos 环境面板）生效。environment-registry 归档时声明不单独部署，本次一并交付。

- **目标环境**：本机 npm 全局 prefix（计划时为 `/opt/homebrew`，入口 `/opt/homebrew/bin/openlogos`，当前为自 npm registry 安装的 `0.16.2`）。
- **授权来源**：用户 2026-10-14 裁定（本提案决策 C04：「本版本需要部署本机全局」）。发布形态沿用 0.15.20 / 0.16.1 的本机全局安装（`npm install -g <tarball>`）。
- **本仓 sync**：environment-registry 改过随包 guard 模板（内置默认豁免新增 `logos/environments.yaml`）与 deployment-designer / deployment-executor 两个 Skill，本次在本仓执行一次 `openlogos sync`，使本仓托管副本与新装的全局包同源（见「本机全局部署与本仓 sync」）。
- 本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；merge、verify、部署执行、smoke、archive 仍按项目执行门。**不改写其他仓库**（包括 runlogos），不在其项目根运行任何命令（含 `openlogos sync`）。
- **版本号边界**：0.16.3 只作本机全局版本，不进入 npm registry。后续公开发布另立 release 提案并按「同号不同字节」规则决定公开版本号（参照 0.16.1 本机版本并入 0.16.2 公开发布的先例）。

### 部署前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS。
2. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时（2026-10-14）为 `0.16.2`，候选为下一 patch `0.16.3`；并执行 `npm view @miniidealab/openlogos@0.16.3 version`，计划时应返回 E404（registry 上不存在该版本）。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，回滚版本改为「当前本机全局版本」，并在部署记录写明实际值。本节版本号是计划值，不是钉死值。
3. **冻结当前本机全局**：记录 `command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`。实际值在部署前重新读取，不在测试或脚本中硬编码主机路径。
4. **先有回滚制品，再动版本号**：
   1. **来源**：在 `$(npm prefix -g)/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，产出 `cli/rollback/miniidealab-openlogos-0.16.2.tgz`。**禁止**从当前工作树打包。
   2. **内容身份**：解包后逐文件计算 SHA-256，与全局安装目录中同名文件比对，`dist/` 下全部文件必须一致；另确认包内不含 `dist/commands/env.js` 与 `dist/lib/deployment-ledger.js`（0.16.2 不含环境登记表）。
   3. **旧行为验证**：在一次性隔离 prefix 中试装该制品：`--version` 为 `0.16.2`；`openlogos env list` 报未知命令。
   4. **记录**：来源安装路径、制品字节数与 SHA-256、内容比对结果与旧行为证据写入部署记录。第 1～3 项任一不满足即判发布前检查失败，不得进入升版。0.16.2 已发布到 npm registry，registry 包可作为第二回滚来源，但以本条冻结制品为准。

### 0.16.3 版本与制品身份

**经升版脚本一次完成**：执行 `node cli/scripts/bump-version.mjs 0.16.3`，由脚本一次更新 `cli/package.json` 与 lockfile 根包、全部随包 plugin manifest（以脚本 `VERSION_CARRIERS` 清单为准）、`cli/src/lib/local-release-candidate.ts` 的 `LOCAL_RELEASE_CANDIDATE_VERSION`（→ `0.16.3`）与 `LOCAL_RELEASE_ROLLBACK_VERSION`（→ `0.16.2`），并调用既有生成器重算 `cli/asset-manifest.json`。

本次 asset-manifest 预期变化只能由生成器写出：

| 资产 | 变化 |
|---|---|
| `dist/commands/env.js`、`dist/lib/environments.js`、`dist/lib/deployment-ledger.js` | 新增（环境登记表、账本读写与锁） |
| `dist/commands/deploy-done.js`、`dist/commands/smoke.js`、`dist/commands/status.js`、`dist/lib/lifecycle-gate.js`、`dist/lib/sandbox.js`、`dist/lib/json-output.js`、`dist/lib/guard-scope-config.js`、`dist/index.js`、`dist/i18n.js` | hash 变化 |
| 随包 guard 模板（各 plugin 模板下的 `guard-check`、`guard-post-check.cjs`、Cursor runtime）、`skills/deployment-designer/SKILL.md`、`skills/deployment-executor/SKILL.md`、`spec/` 下随包规范 | hash 变化（内置默认豁免、Skill 与规范更新） |
| payload `version` 与 `payloadHash` | 随升版重算 |

**禁止手改** `asset-manifest.json` 与派生 hash。任一身份载体残留旧版本即判失败（`UT-S19-46`）；manifest 自洽由 `UT-S19-49` 守。

在 `CHANGELOG.md` 的 `## [Unreleased]` 之后新增 `## [0.16.3]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：

- Added：环境登记表 `logos/environments.yaml` 与 `openlogos env list | show | check`；`deploy-done --env <id> --ref <revision>` 记录部署环境与版本；`smoke --env` 校验部署环境一致性、向 runner 注入 `OPENLOGOS_SMOKE_ENV` 并按结果行 `target_environment` 判定环境证据；本机部署账本 `logos/.openlogos-runtime/deployments.jsonl`；`status --format json` 新增 `environments` 视图；`logos/environments.yaml` 加入 guard 内置默认豁免。
- Fixed：smoke 的 `SMOKE_DEPLOY_MARKER_INVALID` 在 JSON 下带 `error.details.problems`；smoke 先写账本、后写标记，账本写入失败报 `SMOKE_LEDGER_WRITE_FAILED` 且两种 smoke 标记与账本保持一致；`spec/logos.config.schema.json` 的 `guard.exempt` 默认值同步为 3 条。
- 升级提示：已显式配置 `guard.exempt` 的项目不会自动获得新的内置默认豁免，如需免立案编辑 `logos/environments.yaml`，由用户执行 `openlogos exempt add logos/environments.yaml`。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`，必须全绿，范围包括 environment-registry 的 UT-S41-01～UT-S41-11、ST-S41-01～ST-S41-03、UT-S11-96～UT-S11-100、ST-S11-52、UT-S21-11～UT-S21-19、ST-S21-05、UT-S19-58～UT-S19-67、ST-S19-25～ST-S19-27，本提案的 UT-S19-68～UT-S19-71、ST-S19-28、UT-S40-29，以及 `UT-S19-46` / `UT-S19-49`；`npm run build` 通过。
2. 执行真实 `npm pack`，记录 tarball 路径、字节数与 SHA-256，并在部署记录中标为本次**唯一候选制品**。之后的隔离验证、全局安装与回滚演练都只用这个文件，不再重新打包。
3. 解包核对，证明制品带有本次行为，而不只是版本号变化：
   - CLI entry、`--version` 为候选版本，包内 asset-manifest 自洽；
   - 包内存在 `dist/commands/env.js`、`dist/lib/deployment-ledger.js`，`dist/index.js` 注册 `env` 命令与 `deploy-done --ref`；
   - 包内 `claude-plugin-template/bin/guard-check` 的内置默认豁免含 `logos/environments.yaml`；包内 `spec/logos.config.schema.json` 的 `guard.exempt.default` 为 3 条。

### 隔离 Prefix 行为矩阵

用 `mktemp -d` 建一次性 npm prefix，安装固定 tarball，从新 shell 或绝对入口执行。全部项目态都在一次性临时目录内构造（临时项目经候选 `openlogos init` 建立，含活跃提案、`[deploy]` 全勾与 `VERIFY_PASS` 等 smoke 前置），**不得触碰本机全局 prefix、本仓活跃提案与用户其他仓库**。

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| 环境登记全链路 | 临时项目写入含 `test`、`prod` 的 `logos/environments.yaml`：`env check --format json` 通过；`deploy-done --env prod --ref HEAD` 写出单行 JSON `DEPLOY_DONE` 与账本 deploy 行；runner 读取 `OPENLOGOS_SMOKE_ENV` 并写入 `target_environment` 后，`smoke --env prod --format json` 门禁 PASS、`environment_evidence.verified==true`；`env show prod` 与 `status --format json` 的 `environments` 中 prod 的 `last_smoke.verified==true`、`current_ref` 等于部署时的 commit |
| 本次修复 | ① 把 `DEPLOY_DONE` 截断为非法 JSON 后 `smoke --env prod --format json`：错误 `SMOKE_DEPLOY_MARKER_INVALID` 且 `error.details.problems` 为非空数组；② 在运行态目录预先放置新鲜的账本锁文件后执行 `smoke --env prod --format json`：错误 `SMOKE_LEDGER_WRITE_FAILED`、退出码 1，执行前后 `SMOKE_PASS` / `SMOKE_FAIL` 与账本逐字节一致；③ 运行前留有旧 `SMOKE_FAIL`、把提案目录置为只读后执行一次通过的 `smoke --env prod --format json`：错误 `SMOKE_LEDGER_WRITE_FAILED` 且 `error.details.rollback=="complete"`，旧 `SMOKE_FAIL` 仍在、无 `SMOKE_PASS`，账本无本次 smoke 行 |
| 无登记表零回归 | 另一临时项目不写登记表：`deploy-done`、`smoke`、`status` 的退出码与关键字段与 0.16.2 回滚制品上同一夹具的输出一致（`status` 无 `environments` 字段） |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径，`--version` 逐字一致 |
| 回滚演练 | 在隔离 prefix 用 `cli/rollback/miniidealab-openlogos-0.16.2.tgz` 回装（SHA-256 与冻结记录一致），`--version` 回到 `0.16.2`，`openlogos env list` 报未知命令（对照：证明差异确由候选引入） |

### 本机全局部署与本仓 sync

隔离矩阵与回滚演练通过后，按以下顺序执行：

1. 用**同一** tarball 执行 `npm install -g <tarball>` 覆盖本机全局，在新 shell 中复核 entry realpath、`--version`、package.json、asset-manifest 全部同源于候选版本。
2. 在本仓项目根执行 `openlogos sync`，随后逐字节比对：本仓托管的 `.claude/openlogos/bin/guard-check` 与全局包内 `claude-plugin-template/bin/guard-check` 一致；`logos/skills/deployment-designer/SKILL.md`、`logos/skills/deployment-executor/SKILL.md` 与全局包内同名 Skill 一致。sync 产生的托管文件变化随部署记录一起由流程提交，不 push。
3. 写部署记录 `logos/resources/verify/deployment-report.md`：部署身份（版本、tarball 路径与 SHA-256、入口 realpath）；回滚入口（`cli/rollback/miniidealab-openlogos-0.16.2.tgz` 的路径与 SHA-256）；源码回归证据（`npm test`）与安装态证据（隔离矩阵、全局复核与本仓 sync 比对），分开写；末尾提示：已显式配置 `guard.exempt` 的项目需自行执行 `openlogos exempt add logos/environments.yaml` 才能免立案编辑登记表。
4. 经 `openlogos deploy-done` 受控落标，再按流程进入 smoke（SMOKE-core-251～SMOKE-core-253）。

### 失败处置与回滚边界

1. 发布前检查、构建、隔离矩阵或回滚演练任一失败：不安装全局、不执行本仓 sync、不写 `DEPLOY_DONE`，输出失败点与修复建议；删除隔离 prefix 即可回滚隔离环境。
2. 已全局安装后发现问题：用 `cli/rollback/miniidealab-openlogos-0.16.2.tgz` 执行 `npm install -g` 回装，新 shell 复核 `--version` 为 `0.16.2`；若已执行本仓 sync，用回装后的 0.16.2 再执行一次 `openlogos sync` 使托管副本回到 0.16.2 版本，或以 git 恢复 sync 前的托管文件。
3. 本次无数据迁移；`logos.config.json` 无新增必填字段，无需回退。回装 0.16.2 后，项目中的 `logos/environments.yaml` 与运行态账本不被旧版读取，保留不影响旧版行为。
4. 回滚不以手改 asset-manifest 作为修复手段，也不以放宽 verify / smoke 判定「让矩阵变绿」。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`；push 仍是 archive 之后的人类确认点。
- 不改写其他仓库（包括 runlogos）的任何文件，不在其项目根运行任何命令（含 `openlogos sync`）。
- 不在部署步骤中修改 `logos/logos.config.json`，不代用户执行 `openlogos exempt add`。

### 追溯

- 功能规格：§2.93（环境登记表与部署账本）、§2.11（deploy-done 受控落标命令）。
- 根规范：`spec/environments.md`；`spec/cli-json-output.md`「`openlogos env list|show|check --format json`」「`openlogos deploy-done`」「`openlogos smoke`」「`openlogos status`」；`spec/pretooluse-guard.md`「guard.exempt 与内置默认」；`spec/logos.config.schema.json` `guard.exempt`。
- 场景：S41、S21、S19「smoke 环境一致性、环境证据与部署账本（environment-registry）」、S11。
- 测试：见「构建与 Tarball 冻结」第 1 条；安装态 smoke：SMOKE-core-251～SMOKE-core-253。
- 通则：本文件「发布前检查通则：环境事实不入 verify 期断言」。
- 来源提案：environment-registry（决策 C01～C08）；fix-environment-registry-review-gaps（决策 C01～C04）。

## OpenLogos 0.16.4 发布方案（环境部署执行，本地全局）

### 部署目标与授权边界

把 `openlogos deploy` 执行器（script / ci / agent）、版本通道、回滚，以及配套改动的 deployment-designer / deployment-executor 两个 Skill（来源提案 `environment-deploy`，功能规格 §2.94）装进本机全局安装态。RunLogos 的环境面板、一键发布与回滚要调用 `openlogos deploy`，只有全局 `openlogos` 升级后才可用。

- **目标环境**：本机 npm 全局 prefix（计划时为 `/opt/homebrew`，入口 `/opt/homebrew/bin/openlogos`，当前为本地构建的 `0.16.3`）。
- **授权来源**：提案待定决策 C14 的推荐方案（升版 0.16.4，安装到本机全局，并在本仓执行 `openlogos sync`）；全自动运行中以本次 `next --auto` 的 deliver-entry 门 `gate_auto_passed=true` 为执行依据。
- **本仓 sync**：本次改动 deployment-designer / deployment-executor 两个 Skill 并修复其插件分发，本仓执行一次 `openlogos sync`，使本仓托管副本与新装的全局包同源。
- 本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；merge、verify、部署执行、smoke、archive 仍按项目执行门。**不改写其他仓库**（包括 runlogos），不在其项目根运行任何命令。
- **版本号边界**：0.16.4 只作本机全局版本，不进入 npm registry；后续公开发布另立 release 提案。

### 部署前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS。
2. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.3`），候选为下一 patch `0.16.4`；执行 `npm view @miniidealab/openlogos@0.16.4 version`，应返回 E404。若实施前已有其他提案升版或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，回滚版本改为「当前本机全局版本」，并在部署记录写明实际值。
3. **冻结当前本机全局**：记录 `command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`；实际值在部署前重新读取，不在测试或脚本中硬编码。
4. **先有回滚制品，再动版本号**：
   1. **来源**：在 `$(npm prefix -g)/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，产出 `cli/rollback/miniidealab-openlogos-0.16.3.tgz`。**禁止**从当前工作树打包。
   2. **内容身份**：解包后逐文件计算 SHA-256，与全局安装目录中同名文件比对，全部一致；另确认包内不含 `dist/commands/deploy.js`（0.16.3 不含部署执行器）。
   3. **旧行为验证**：在一次性隔离 prefix 中试装该制品：`--version` 为 `0.16.3`；`openlogos deploy --env x` 报未知命令。
   4. **记录**：来源安装路径、制品字节数与 SHA-256、内容比对结果与旧行为证据写入部署记录。任一项不满足即判发布前检查失败，不得进入升版。

### 0.16.4 版本与制品身份

执行 `node cli/scripts/bump-version.mjs 0.16.4`，由脚本一次更新全部版本载体（以脚本 `VERSION_CARRIERS` 为准）与 `cli/src/lib/local-release-candidate.ts` 的候选 / 回滚版本（→ `0.16.4` / `0.16.3`），并调用既有生成器重算 `cli/asset-manifest.json`。asset-manifest 的变化只能由生成器写出，**禁止手改**；预期新增 `dist/commands/deploy.js`、`dist/lib/deploy-runner.js`、`dist/lib/deploy-ci.js` 等，`skills/deployment-executor/SKILL.md` 新登记，两个部署 Skill 与随包规范的 hash 变化。

在 `CHANGELOG.md` 的 `## [Unreleased]` 之后新增 `## [0.16.4]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：Added（`openlogos deploy` 三种执行方式、版本通道、回滚、dry-run、部署日志与密钥遮盖；deployment-designer 产出部署脚本与 `deploy` 条目）、Changed（smoke 以账本核对部署身份，`SMOKE_DEPLOY_SUPERSEDED`；环境视图 `current_ref` 只认已确认版本并新增 `previous_ref`）、Fixed（两个部署 Skill 的插件分发与 asset-manifest 登记）。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`，必须全绿，范围包括本提案的 `core-S42-test-cases.md` 全部用例、`core-S41-test-cases.md` 与 `core-S19-test-cases.md` 中 environment-deploy 新增用例，以及 `UT-S19-46` / `UT-S19-49`；`npm run build` 通过。
2. 执行真实 `npm pack`，产出 `cli/miniidealab-openlogos-0.16.4.tgz`，记录字节数与 SHA-256，并在部署记录中标为本次**唯一候选制品**。之后的隔离验证、全局安装与回滚演练都只用这个文件。
3. 解包核对制品带有本次行为：`--version` 与包内 asset-manifest 为候选版本且自洽；包内存在 `dist/commands/deploy.js`，`dist/index.js` 注册 `deploy` 命令；包内 `skills/deployment-executor/SKILL.md` 与 `claude-plugin-template/skills/deployment-executor/SKILL.md` 都存在且与源文件一致。

### 隔离 Prefix 行为矩阵

用 `mktemp -d` 建一次性 npm prefix，安装固定 tarball，从绝对入口执行。全部项目态都在一次性临时 git 项目内构造，**不得触碰本机全局 prefix、本仓活跃提案与用户其他仓库**；部署目标是临时目录中的「环境」（脚本把文件写入临时目录模拟发布），不触达任何真实服务。

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| script 版本通道 | 临时项目登记 `staging`（`deploy.mode: script`），仓库中两个 tag 各带一版部署脚本；`deploy --env staging --ref <tag1>` 成功，脚本在该 commit 的隔离工作树中运行（写出的版本标识等于 tag1 的 commit），账本 `channel=version`、`result=done`、`ref` 为该 commit；工作区未提交改动未被部署 |
| 回滚 | 再部署 tag2 后 `deploy --env staging --rollback` 重新部署 tag1，账本 `rollback=true`、`rollback_from` 为 tag2 的 commit；`env show staging` 的 `current_ref` / `previous_ref` 正确 |
| 提案通道 | 临时项目活跃提案处于 ready-to-deploy、无任何旧部署报告：`deploy --env staging` 成功，部署报告追加本次结果，`[deploy]` 勾选、`DEPLOY_DONE` 与账本同一 `deploy_id`；随后 `smoke --env staging` 得到 `verified=true` |
| dry-run 与失败 | `--dry-run` 不写任何文件；脚本非零退出时 `DEPLOY_FAILED`、账本 `result=failed`、`current_ref` 不变，日志中声明密钥的值被替换为 `***` |
| 并发锁 | 一个部署运行中再次 `deploy --env staging` 报 `DEPLOY_IN_PROGRESS` 且零执行 |
| 无登记表零回归 | 另一临时项目不写登记表：`deploy-done`、`smoke`、`status` 的退出码与关键字段与 0.16.3 回滚制品上同一夹具的输出一致 |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径，`--version` 逐字一致 |
| 回滚演练 | 在隔离 prefix 用 `cli/rollback/miniidealab-openlogos-0.16.3.tgz` 回装（SHA-256 与冻结记录一致），`--version` 回到 `0.16.3`，`openlogos deploy` 报未知命令 |

ci 方式在矩阵中以替身 `gh`（本地脚本，按约定输出 dispatch 响应、运行状态与 `openlogos-deploy-result`）验证，不触发真实 GitHub Actions。

### 本机全局部署与本仓 sync

隔离矩阵与回滚演练通过后，按以下顺序执行：

1. 用**同一** tarball 执行 `npm install -g <绝对路径>/cli/miniidealab-openlogos-0.16.4.tgz` 覆盖本机全局，在新 shell 中复核 entry realpath、`--version`、package.json、asset-manifest 全部同源于候选版本。
2. 在本仓项目根执行 `openlogos sync`，随后逐字节比对：本仓托管的 `.claude/openlogos/bin/guard-check` 与全局包内 `claude-plugin-template/bin/guard-check` 一致；`logos/skills/deployment-designer/SKILL.md`、`logos/skills/deployment-executor/SKILL.md` 与全局包内同名 Skill 一致。sync 若再次向 `.claude/settings.json` 重复加入 SessionStart hook，按既有先例（提交 `bf61f6f`）还原。sync 产生的托管文件变化随部署记录一起由流程提交，不 push。
3. 写部署记录 `logos/resources/verify/deployment-report.md`（追加一节）：部署身份（版本、tarball 路径与 SHA-256、入口 realpath）；回滚入口（`cli/rollback/miniidealab-openlogos-0.16.3.tgz` 的路径与 SHA-256）；源码回归证据与安装态证据分开写。
4. 经 `openlogos deploy-done` 受控落标（本仓无登记表，不带 `--env`），再按流程进入 smoke（SMOKE-core-254～SMOKE-core-257）。

### 失败处置与回滚边界

1. 发布前检查、构建、隔离矩阵或回滚演练任一失败：不安装全局、不执行本仓 sync、不写 `DEPLOY_DONE`，输出失败点与修复建议；删除隔离 prefix 即可回滚隔离环境。
2. 已全局安装后发现问题：用 `cli/rollback/miniidealab-openlogos-0.16.3.tgz` 执行 `npm install -g`（绝对路径）回装，新 shell 复核 `--version` 为 `0.16.3`；若已执行本仓 sync，用回装后的 0.16.3 再执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
3. 本次无数据迁移。回装 0.16.3 后，账本中 0.16.4 写出的新形态记录会被旧版计为坏行并跳过，保留不影响旧版行为；运行态目录中的部署日志、锁与未决记录不被旧版读取。
4. 回滚不以手改 asset-manifest 作为修复手段，也不以放宽 verify / smoke 判定「让矩阵变绿」。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令（含 `openlogos sync`）。
- 不在本仓配置 `logos/environments.yaml` 或真实部署目标；本仓自身的发布仍按本方案执行，不改用 `openlogos deploy`。

### 追溯

- 功能规格：§2.94（环境部署执行）、§2.93（环境登记表与部署账本）。
- 根规范：`spec/environments.md` §11；`spec/cli-json-output.md`「`openlogos deploy --format json`」。
- 场景：S42、S41、S19「smoke 部署身份核对（environment-deploy）」、S21。
- 测试：见「构建与 Tarball 冻结」第 1 条；安装态 smoke：SMOKE-core-254～SMOKE-core-257。
- 来源提案：environment-deploy（决策 C01～C15，D13）。

## OpenLogos 0.16.5 发布方案（环境晋级与审批，本地全局）

### 部署目标与授权边界

把晋级顺序（`promote_from`）、审批门禁（`require_approval` 与 `openlogos approve`）、`--force-promote` 留痕越过、`deploy-done` 对受门环境的拒绝、guard 受限命令与已配置门禁的登记表保护，以及配套改动的 deployment-designer / deployment-executor 两个 Skill（来源提案 `environment-promotion-approval`，功能规格 §2.95）装进本机全局安装态。RunLogos 的审批入口与「晋级到生产」按钮要调用 `openlogos approve` 与新的 `deploy` 前置检查，只有全局 `openlogos` 升级后才可用。

- **目标环境**：本机 npm 全局 prefix（计划时为 `/opt/homebrew`，入口 `/opt/homebrew/bin/openlogos`，当前为本机全局 `0.16.4`）。
- **授权来源**：提案待定决策 C10 的推荐方案（升版 0.16.5，安装到本机全局，并在本仓执行 `openlogos sync`）；全自动运行中以本次 `next --auto` 的 deliver-entry 门 `gate_auto_passed=true` 为执行依据。本仓没有登记表、也不配置门禁，部署本仓自身不受本提案的两道门影响。
- **本仓 sync**：本次改动 guard 受限命令识别（`plugin/bin/guard-check`）与两个部署 Skill，本仓执行一次 `openlogos sync`，使本仓托管的 guard-check 与 Skill 副本与新装的全局包同源。
- 本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；merge、verify、部署执行、smoke、archive 仍按项目执行门。**不改写其他仓库**（包括 runlogos），不在其项目根运行任何命令。
- **版本号边界**：0.16.5 只作本机全局版本，不进入 npm registry；后续公开发布另立 release 提案。

### 部署前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS。
2. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.4`），候选为下一 patch `0.16.5`；执行 `npm view @miniidealab/openlogos@0.16.5 version`，应返回 E404。若实施前已有其他提案升版或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，回滚版本改为「当前本机全局版本」，并在部署记录写明实际值。
3. **冻结当前本机全局**：记录 `command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`；实际值在部署前重新读取，不在测试或脚本中硬编码。
4. **先有回滚制品，再动版本号**：
   1. **来源**：在 `$(npm prefix -g)/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，产出 `cli/rollback/miniidealab-openlogos-0.16.4.tgz`。**禁止**从当前工作树打包。
   2. **内容身份**：解包后逐文件计算 SHA-256，与全局安装目录中同名文件比对，全部一致；另确认包内不含 `dist/commands/approve.js`（0.16.4 不含审批命令）。
   3. **旧行为验证**：在一次性隔离 prefix 中试装该制品：`--version` 为 `0.16.4`；`openlogos approve --env x --ref HEAD` 报未知命令。
   4. **记录**：来源安装路径、制品字节数与 SHA-256、内容比对结果与旧行为证据写入部署记录。任一项不满足即判发布前检查失败，不得进入升版。

### 0.16.5 版本与制品身份

执行 `node cli/scripts/bump-version.mjs 0.16.5`，由脚本一次更新全部版本载体（以脚本 `VERSION_CARRIERS` 为准）与 `cli/src/lib/local-release-candidate.ts` 的候选 / 回滚版本（→ `0.16.5` / `0.16.4`），并调用既有生成器重算 `cli/asset-manifest.json`。asset-manifest 的变化只能由生成器写出，**禁止手改**；预期新增 `dist/commands/approve.js`，`claude-plugin-template/bin/guard-check`、两个部署 Skill 与随包规范的 hash 变化。

在 `CHANGELOG.md` 的 `## [Unreleased]` 之后新增 `## [0.16.5]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：Added（`openlogos approve`、`promote_from` / `require_approval` 生效、`--force-promote` 留痕越过、EnvView 新字段）、Changed（`--auto` 新增硬停点；`deploy-done --env` 对受门环境拒绝；guard 受限命令清单扩展、已配置门禁的登记表不再适用默认豁免）、升级提示（已写了两个字段的项目此前只得 `ENV_UNKNOWN_FIELD` 警告，升级后开始生效）。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`，必须全绿，范围包括本提案 `core-S43-test-cases.md` 全部用例、`core-S41-test-cases.md` 中 UT-S41-16～UT-S41-19、ST-S41-05，`core-S09-test-cases.md` 中 UT-S09-461～UT-S09-466、ST-S09-205，以及 `UT-S19-46` / `UT-S19-49`；`npm run build` 通过。
2. 执行真实 `npm pack`，产出 `cli/miniidealab-openlogos-0.16.5.tgz`，记录字节数与 SHA-256，并在部署记录中标为本次**唯一候选制品**。之后的隔离验证、全局安装与回滚演练都只用这个文件。
3. 解包核对制品带有本次行为：`--version` 与包内 asset-manifest 为候选版本且自洽；包内存在 `dist/commands/approve.js`，`dist/index.js` 注册 `approve` 命令与 `--force-promote`；包内 `claude-plugin-template/bin/guard-check` 含新增受限命令与已配置门禁的登记表判定；两个部署 Skill 与源文件一致。

### 隔离 Prefix 行为矩阵

用 `mktemp -d` 建一次性 npm prefix，安装固定 tarball，从绝对入口执行。全部项目态都在一次性临时 git 项目内构造，**不得触碰本机全局 prefix、本仓活跃提案与用户其他仓库**；部署目标是临时目录中的「环境」（脚本把文件写入临时目录模拟发布），不触达任何真实服务。

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| 登记表校验 | prod 配置 `promote_from: staging`、`require_approval: true` 时 `env check` 通过；指向不存在环境、自身或成环时 `ENV_FIELD_INVALID` |
| 晋级拦截与留痕越过 | staging 未验证 X 时 `deploy --env prod --ref X` 报 `DEPLOY_PROMOTION_UNVERIFIED` 且零执行；staging smoke 验证 X 后晋级通过；`--force-promote "<理由>"` 越过时记录 `promotion_override_reason` |
| 审批拦截、写入与使用 | 未审批时 `DEPLOY_APPROVAL_REQUIRED`（details 含 approve 命令）；`approve` 写入一条记录、重复执行幂等；审批后部署成功、记录 `approval_id`；成功一次后再次部署重新要求审批；部署失败不使用审批 |
| 受门环境 `deploy-done` | `deploy-done --env prod` 报 `DEPLOY_DONE_GATED_ENV` 且零写入 |
| 未配置门禁零回归 | 无登记表、有登记表但无门、已启用部署执行但无门三种夹具：`env` / `status` / `deploy` / `deploy-done` / `smoke` 的退出码与关键字段和 0.16.4 回滚制品上同一夹具的输出一致 |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径，`--version` 逐字一致 |
| 回滚演练 | 在隔离 prefix 用 `cli/rollback/miniidealab-openlogos-0.16.4.tgz` 回装（SHA-256 与冻结记录一致），`--version` 回到 `0.16.4`，`openlogos approve` 报未知命令 |

guard 的受限命令与已配置门禁的登记表判定在源码测试（`core-S09-test-cases.md` 新增用例）中以真实 guard-check 脚本与构造的 hook 输入验证；安装态由 SMOKE-core-258 核对包内 guard-check 与本仓托管副本同源。

### 本机全局部署与本仓 sync

隔离矩阵与回滚演练通过后，按以下顺序执行：

1. 用**同一** tarball 执行 `npm install -g <绝对路径>/cli/miniidealab-openlogos-0.16.5.tgz` 覆盖本机全局，在新 shell 中复核 entry realpath、`--version`、package.json、asset-manifest 全部同源于候选版本。
2. 在本仓项目根执行 `openlogos sync`，随后逐字节比对：本仓托管的 `.claude/openlogos/bin/guard-check` 与全局包内 `claude-plugin-template/bin/guard-check` 一致；`logos/skills/deployment-designer/SKILL.md`、`logos/skills/deployment-executor/SKILL.md` 与全局包内同名 Skill 一致；生成的 `CLAUDE.md` / `AGENTS.md` 含新增硬红线条目。sync 若再次向 `.claude/settings.json` 重复加入 SessionStart hook，按既有先例（提交 `bf61f6f`）还原。sync 产生的托管文件变化随部署记录一起由流程提交，不 push。
3. 写部署记录 `logos/resources/verify/deployment-report.md`（追加一节）：部署身份（版本、tarball 路径与 SHA-256、入口 realpath）；回滚入口（`cli/rollback/miniidealab-openlogos-0.16.4.tgz` 的路径与 SHA-256）；源码回归证据与安装态证据分开写。
4. 经 `openlogos deploy-done` 受控落标（本仓无登记表，不带 `--env`），再按流程进入 smoke（SMOKE-core-258～SMOKE-core-262）。

### 失败处置与回滚边界

1. 发布前检查、构建、隔离矩阵或回滚演练任一失败：不安装全局、不执行本仓 sync、不写 `DEPLOY_DONE`，输出失败点与修复建议；删除隔离 prefix 即可回滚隔离环境。
2. 已全局安装后发现问题：用 `cli/rollback/miniidealab-openlogos-0.16.4.tgz` 执行 `npm install -g`（绝对路径）回装，新 shell 复核 `--version` 为 `0.16.4`；若已执行本仓 sync，用回装后的 0.16.4 再执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
3. 本次无数据迁移。回装 0.16.4 后，账本中的 `approval` 记录会被旧版计为坏行并跳过，deploy 记录的三个新字段被忽略；登记表中的两个字段恢复为 `ENV_UNKNOWN_FIELD` 警告，门禁不再生效。
4. 回滚不以手改 asset-manifest 作为修复手段，也不以放宽 verify / smoke 判定「让矩阵变绿」。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令（含 `openlogos sync`）。
- 不在本仓配置 `logos/environments.yaml`、门禁或真实部署目标；本仓自身的发布仍按本方案执行。

### 追溯

- 功能规格：§2.95（环境晋级与部署审批）、§2.93、§2.94。
- 根规范：`spec/environments.md` §12；`spec/cli-json-output.md`「`openlogos approve --format json`」；`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」；`spec/change-management.md`。
- 场景：S43、S42、S41、S21、S09。
- 测试：见「构建与 Tarball 冻结」第 1 条；安装态 smoke：SMOKE-core-258～SMOKE-core-262。
- 来源提案：environment-promotion-approval（决策 C01～C11，D14）。

## OpenLogos 0.16.6 发布方案（提案默认部署环境，本地全局）

### 部署目标与授权边界

把登记表顶层字段 `proposal_default_env` 的校验与 `env list` 输出，以及配套改动的 change-writer / deployment-designer 两个 Skill（来源提案 `proposal-default-environment`，功能规格 §2.93.1、§2.93.6）装进本机全局安装态。change-writer 的新规则只有在全局 `openlogos` 升级、本仓执行 `openlogos sync` 后，才会在真实填写提案时生效。

- **目标环境**：本机 npm 全局 prefix（计划时为 `/opt/homebrew`，入口 `/opt/homebrew/bin/openlogos`，当前为本机全局 `0.16.5`）。
- **授权来源**：用户 2026-10-15 对提案决策 C04 的回答「要，按推荐方案发布 0.16.6 到本机全局」（`category: deployment`, `source: user`）；全自动运行中以本次 `next --auto` 的 deliver-entry 门 `gate_auto_passed=true` 为执行依据。本仓没有登记表，本方案不涉及晋级与审批门禁。
- **本仓 sync**：本次改动 change-writer 与 deployment-designer 两个 Skill，本仓执行一次 `openlogos sync`，使本仓托管的 Skill 副本与新装的全局包同源。
- 本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；merge、verify、部署执行、smoke、archive 仍按项目执行门。**不改写其他仓库**（包括 runlogos），不在其项目根运行任何命令。
- **版本号边界**：0.16.6 只作本机全局版本，不进入 npm registry；后续公开发布另立 release 提案。

### 部署前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS。
2. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.5`），候选为下一 patch `0.16.6`；执行 `npm view @miniidealab/openlogos@0.16.6 version`，应返回 E404。若实施前已有其他提案升版或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，回滚版本改为「当前本机全局版本」，并在部署记录写明实际值。
3. **冻结当前本机全局**：记录 `command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`；实际值在部署前重新读取，不在测试或脚本中硬编码。
4. **先有回滚制品，再动版本号**：
   1. **来源**：在 `$(npm prefix -g)/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，产出 `cli/rollback/miniidealab-openlogos-0.16.5.tgz`。**禁止**从当前工作树打包。
   2. **内容身份**：解包后逐文件计算 SHA-256，与全局安装目录中同名文件比对，全部一致；另确认包内 `skills/change-writer/SKILL.md` 不含 `proposal_default_env`（0.16.5 不认识该字段）。
   3. **旧行为验证**：在一次性隔离 prefix 中试装该制品：`--version` 为 `0.16.5`；对写有 `proposal_default_env` 的登记表执行 `env check --format json`，`warnings` 含 `ENV_UNKNOWN_FIELD`（`field=proposal_default_env`）。
   4. **记录**：来源安装路径、制品字节数与 SHA-256、内容比对结果与旧行为证据写入部署记录。任一项不满足即判发布前检查失败，不得进入升版。

### 0.16.6 版本与制品身份

执行 `node cli/scripts/bump-version.mjs 0.16.6`，由脚本一次更新全部版本载体（以脚本 `VERSION_CARRIERS` 为准）与 `cli/src/lib/local-release-candidate.ts` 的候选 / 回滚版本（→ `0.16.6` / `0.16.5`），并调用既有生成器重算 `cli/asset-manifest.json`。asset-manifest 的变化只能由生成器写出，**禁止手改**；预期 change-writer、deployment-designer 两个 Skill 与随包规范（`spec/environments.md`、`spec/cli-json-output.md`）的 hash 变化。

在 `CHANGELOG.md` 的 `## [Unreleased]` 之后新增 `## [0.16.6]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：Added（登记表 `proposal_default_env`、`env list` 输出该字段）、Changed（change-writer 需要部署时以默认环境为目标、不再逐案询问目标环境，部署方式 / 回滚 / smoke 依据不全时只问缺项；deployment-designer 不自行设置默认环境）、升级提示（已写了该字段的登记表此前只得 `ENV_UNKNOWN_FIELD` 警告，升级后开始校验；指向不存在的环境、alias 或非字符串值会使登记表判为非法）。

### 构建与 Tarball 冻结

1. 升版后复跑 `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`，必须全绿，范围包括 `core-S41-test-cases.md` 中 UT-S41-20～UT-S41-23、ST-S41-06，以及既有 S41 全部用例；`npm run build` 通过。
2. 执行真实 `npm pack`，产出 `cli/miniidealab-openlogos-0.16.6.tgz`，记录字节数与 SHA-256，并在部署记录中标为本次**唯一候选制品**。之后的隔离验证、全局安装与回滚演练都只用这个文件。
3. 解包核对制品带有本次行为：`--version` 与包内 asset-manifest 为候选版本且自洽；包内 `skills/change-writer/SKILL.md` 与 `skills/deployment-designer/SKILL.md` 与源文件一致且含 `proposal_default_env` 规则。

### 隔离 Prefix 行为矩阵

用 `mktemp -d` 建一次性 npm prefix，安装固定 tarball，从绝对入口执行。全部项目态都在一次性临时 git 项目内构造，**不得触碰本机全局 prefix、本仓活跃提案与用户其他仓库**，不触达任何真实服务。

| 类别 | 必须证明 |
|---|---|
| candidate identity | version、entry realpath、package / asset hash 全部来自固定 tarball，无 workspace link |
| 默认环境校验 | `proposal_default_env: test`（已登记 id）时 `env check` 无 error、无 `ENV_UNKNOWN_FIELD`；指向配置了 `promote_from` / `require_approval` 的环境同样通过；指向未登记环境、alias、大小写不一致的 id 或非字符串时 `ENV_FIELD_INVALID`，`deploy-done --env` 与 `smoke --env` 按登记表非法拒绝 |
| `env list` / `env show` 输出 | 配置时 `env list` data 顶层 `proposal_default_env` 为该 id，文本模式含「（提案默认）」标注；未配置时 data 不含该键；`env show` 对配置了 `deploy` 的环境输出 `environment.deploy`（实际引用），对未配置的环境不输出该键 |
| 未配置零回归 | 无登记表、有登记表但未配置该字段两种夹具：`env` / `status` / `deploy-done` / `smoke` 的退出码与关键字段和 0.16.5 回滚制品上同一夹具的输出一致 |
| 全局零触碰 | 矩阵执行前后 `command -v openlogos` 指向同一路径，`--version` 逐字一致 |
| 回滚演练 | 在隔离 prefix 用 `cli/rollback/miniidealab-openlogos-0.16.5.tgz` 回装（SHA-256 与冻结记录一致），`--version` 回到 `0.16.5`，含该字段的登记表回到 `ENV_UNKNOWN_FIELD` 警告 |

### 本机全局部署与本仓 sync

隔离矩阵与回滚演练通过后，按以下顺序执行：

1. 用**同一** tarball 执行 `npm install -g <绝对路径>/cli/miniidealab-openlogos-0.16.6.tgz` 覆盖本机全局，在新 shell 中复核 entry realpath、`--version`、package.json、asset-manifest 全部同源于候选版本。
2. 在本仓项目根执行 `openlogos sync`，随后逐字节比对：`logos/skills/change-writer/SKILL.md`、`logos/skills/deployment-designer/SKILL.md` 与全局包内同名 Skill 一致。sync 若再次向 `.claude/settings.json` 重复加入 SessionStart hook，按既有先例（提交 `bf61f6f`）还原。sync 产生的托管文件变化随部署记录一起由流程提交，不 push。
3. 写部署记录 `logos/resources/verify/deployment-report.md`（追加一节）：部署身份（版本、tarball 路径与 SHA-256、入口 realpath）；回滚入口（`cli/rollback/miniidealab-openlogos-0.16.5.tgz` 的路径与 SHA-256）；源码回归证据与安装态证据分开写。
4. 经 `openlogos deploy-done` 受控落标（本仓无登记表，不带 `--env`），再按流程进入 smoke（SMOKE-core-263～SMOKE-core-267）。

### 失败处置与回滚边界

1. 发布前检查、构建、隔离矩阵或回滚演练任一失败：不安装全局、不执行本仓 sync、不写 `DEPLOY_DONE`，输出失败点与修复建议；删除隔离 prefix 即可回滚隔离环境。
2. 已全局安装后发现问题：用 `cli/rollback/miniidealab-openlogos-0.16.5.tgz` 执行 `npm install -g`（绝对路径）回装，新 shell 复核 `--version` 为 `0.16.5`；若已执行本仓 sync，用回装后的 0.16.5 再执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
3. 本次无数据迁移，账本格式不变。回装 0.16.5 后，登记表中的 `proposal_default_env` 恢复为 `ENV_UNKNOWN_FIELD` 警告，change-writer 回到每案询问目标环境。
4. 回滚不以手改 asset-manifest 作为修复手段，也不以放宽 verify / smoke 判定「让矩阵变绿」。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令（含 `openlogos sync`）。
- 不在本仓配置 `logos/environments.yaml` 或 `proposal_default_env`；本仓自身的发布仍按本方案执行。

### 追溯

- 功能规格：§2.93.1、§2.93.6。
- 根规范：`spec/environments.md` §2.2、§7.2、§13；`spec/cli-json-output.md`「`env list`（data）」。
- 场景：S41。
- 测试：见「构建与 Tarball 冻结」第 1 条（含 UT-S41-23）；安装态 smoke：SMOKE-core-263～SMOKE-core-267。
- 来源提案：proposal-default-environment（决策 C01～C09，D15）。

## 本机测试环境脚本部署（scripts/deploy-local.mjs）

> 来源提案：local-install-deploy-script（决策 C01～C04）。本节是部署到本仓 `test` 环境（本机 npm 全局安装态）的通用方案，取代此前各版本「本地全局」发布方案中逐版本复写的冻结、打回滚包、打包、试装、全局安装与复核步骤。此后需要部署到 `test` 的提案直接引用本节，只在各自的发布方案中补写与本次改动相关的版本号、CHANGELOG、源码回归范围、`openlogos sync` 与安装态 smoke 用例。执行机制见 `spec/environments.md` §11（script 方式），本节不改变 CLI 行为。

### 一、适用范围与授权边界

- **目标环境**：`logos/environments.yaml` 中的 `test`（别名 本地 / 测试 / local / local-global / staging），即当前开发机的 npm 全局 prefix（计划时为 `/opt/homebrew`，入口 `/opt/homebrew/bin/openlogos`）。实际 prefix 与入口在每次部署时由脚本重新读取，不在方案、脚本或测试中硬编码。
- **入口命令**：
  - 提案通道：`openlogos deploy --env test`（存在活跃提案且处于 ready-to-deploy 时的默认通道；部署请求 HEAD）。
  - 版本通道：`openlogos deploy --env test --ref <版本>`，或 `openlogos deploy --env test --rollback`。
  - 部署前预检：`openlogos deploy --env test --dry-run`（零执行、零写入）。
- **职责划分**：CLI 负责前置检查、环境锁、在请求 commit 的隔离工作树中执行脚本、写账本、提案通道的部署报告与 `DEPLOY_DONE`、`--rollback` 目标选择；脚本只负责「把请求 commit 的 CLI 装到本机全局并证明装对了」。
- **授权**：部署执行、smoke、archive 仍按项目执行门：半自动模式逐次由用户明确授权，`next --auto` 模式按 deliver-entry 门的 standing 授权执行。本节**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；公开发布属 `prod`，另行立案。

### 二、登记表配置

`logos/environments.yaml` 的 `test` 环境写入：

```yaml
    deploy:
      mode: script
      script: scripts/deploy-local.mjs
```

- 不设 `args` 与 `timeout_sec`，沿用默认 `workdir: worktree`、`timeout_sec: 1800`。
- `test` 不配置 `promote_from` / `require_approval`，登记表保持 guard 内置豁免；`secrets` 为空，脚本不读取任何密钥。
- 脚本必须存在于请求 commit 的树中且带可执行位（git 文件模式 `100755`），否则 CLI 在执行前拒绝。因此**早于本脚本的提交无法经 `openlogos deploy` 部署到 `test`**（见「五、回滚口径」）。

### 三、部署前置

1. 提案通道：本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS；需要升版的提案已在实现中执行 `node cli/scripts/bump-version.mjs <版本>` 并提交。脚本**不升版**，只安装请求 commit 中 `cli/package.json` 声明的版本。
2. 请求 commit 已提交。`workdir: worktree` 只检出已提交内容，工作区中未提交的改动不会被部署。
3. `openlogos env check` 无 error；`openlogos deploy --env test --dry-run` 通过。
4. 本机可执行 `npm`、`node`、`git`，且 `npm ci` 能取得 `cli/package-lock.json` 所列依赖（本机缓存或网络）。

### 四、脚本执行顺序

脚本由 CLI 以参数数组直接执行（不经 shell），工作目录是请求 commit 的隔离工作树。CLI 注入的 `OPENLOGOS_DEPLOY_ENV`、`OPENLOGOS_DEPLOY_REF`、`OPENLOGOS_DEPLOY_ID`、`OPENLOGOS_DEPLOY_CHANNEL` 是脚本唯一的输入。顺序固定，不得调换：

| 步骤 | 动作 | 通过条件 |
|---|---|---|
| ① 输入校验 | 检查 `OPENLOGOS_DEPLOY_ENV`、`OPENLOGOS_DEPLOY_REF`、`OPENLOGOS_DEPLOY_ID` 齐全；当前工作树 `git rev-parse HEAD` 等于 `OPENLOGOS_DEPLOY_REF` | 全部成立 |
| ② 冻结当前全局 | 读取 `npm prefix -g`、`command -v openlogos` 及其 realpath、`openlogos --version`（记为 `previous_version`）、全局安装目录 `dist/index.js` 的 SHA-256（记为 `previous_entry_sha256`） | 读取成功；未全局安装时 `previous_version`、`previous_entry_sha256` 为 null |
| ③ 回滚制品 | 已全局安装时，在 `$(npm prefix -g)/lib/node_modules/@miniidealab/openlogos` 执行 `npm pack --ignore-scripts`，制品保存为主工作树 `logos/.openlogos-runtime/local-install/rollback/<deploy_id>.tgz`，记录 SHA-256。**禁止**从工作树打包回滚制品 | 制品存在且非空；未全局安装时回滚制品为 null，跳过 ④ |
| ④ 回滚制品验证 | 在 `mktemp -d` 隔离 prefix 中安装同一 SHA-256 的回滚制品，从隔离入口执行 `--version` | `--version` 等于 `previous_version`，隔离安装目录 `dist/index.js` 的 SHA-256 等于 `previous_entry_sha256` |
| ⑤ 构建候选 | 在工作树 `cli/` 执行 `npm ci` 与 `npm pack`（`prepack` 完成构建与模板组装），得到唯一候选 tarball；复制保存为 `logos/.openlogos-runtime/local-install/candidates/<deploy_id>.tgz`，记录候选版本、tarball SHA-256 与包内 `package/dist/index.js` 的 SHA-256（`candidate_entry_sha256`） | 恰好产出一个 tarball，包内版本等于工作树 `cli/package.json` 版本 |
| ⑥ 候选隔离试装 | 在另一个 `mktemp -d` 隔离 prefix 中安装保存的候选，从隔离入口执行 `--version` | `--version` 等于候选版本 |
| ⑦ 全局安装 | `npm install -g <保存的候选绝对路径>` | 退出码 0 |
| ⑧ 全局复核 | 新进程重新解析 `command -v openlogos`，读取 realpath、`--version`、全局安装目录 `package.json` 与 `dist/index.js` | 入口 realpath 位于 `npm prefix -g` 之下；`--version` 与 `package.json.version` 等于候选版本；`dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256` |
| ⑨ 写回执 | 以「同目录临时文件写入 → 原子替换」写 `logos/.openlogos-runtime/local-install/last-deploy.json`（见「六、回执」），不留下半个 JSON | 替换成功 |

- 主工作树运行态目录经 `git rev-parse --path-format=absolute --git-common-dir` 定位（取其上级目录为主工作树根），不写入隔离工作树——后者在脚本结束后由 CLI 删除。
- 两个隔离 prefix 在脚本结束时删除；回滚制品与候选 tarball 保留，脚本不自动清理。
- 每一步向 stdout 输出一行带步骤编号的进度，失败时向 stderr 输出失败步骤、命令与输出摘要；完整输出由 CLI 写入 `logos/.openlogos-runtime/deploy-logs/<deploy_id>.log`。

### 五、失败处置与回滚口径

**失败处置（脚本内）**：

1. ①～⑥ 任一步失败：不执行 ⑦，本机全局入口、`--version` 与 `dist/index.js` 前后不变；写 `result=failed`、`restored=false`、`restore_error=null` 的回执（① 输入校验失败时运行态目录可能无法定位，此时不写回执），脚本非零退出，CLI 在账本记 `result=failed`、`failure_reason=exit-code`。
2. **全局已被改动后的任何错误**——⑦ 安装、⑧ 复核或 ⑨ 写回执失败（delta r1 F2）——且有回滚制品：脚本在执行 ⑦ 之前即记下「全局将被改动」，此后任何使本次不能成功完成的错误都进入本分支，不得在全局已换包时直接退出或吞掉错误后以 0 退出。脚本自动执行 `npm install -g <回滚制品绝对路径>`，再按 ④ 的判据复核全局（`--version` 等于 `previous_version`、`dist/index.js` 哈希等于 `previous_entry_sha256`）。复核通过记 `restored=true`；回装或复核失败记 `restored=false`，`restore_error` 写失败步骤与输出摘要，并在 stderr 与回执中给出人工恢复命令 `npm install -g <回滚制品绝对路径>`。两种情况脚本都非零退出、`result=failed`、`failed_step` 为实际失败的步骤（`⑦` / `⑧` / `⑨`）。
3. 同上的错误发生而没有回滚制品（部署前未全局安装）：脚本不自动卸载，记 `restored=false`，`restore_error` 写明无回滚制品，并在 stderr 与回执中给出人工恢复命令 `npm uninstall -g @miniidealab/openlogos`；人工执行后复核 `command -v openlogos` 解析不到，即回到部署前的未安装状态。脚本非零退出。
4. **失败分支的回执也写不出**（如 ⑨ 的目标被目录占据、运行态目录不可写）：不影响第 2、3 条回装与复核的执行。脚本把失败步骤、回装与复核结果、回滚制品绝对路径（或「无回滚制品」）与人工恢复命令逐行输出到 stderr——CLI 将其写入 `logos/.openlogos-runtime/deploy-logs/<deploy_id>.log`——然后非零退出。回执写不出不得成为跳过恢复的理由。
5. 脚本非零退出时，CLI 记 `result=failed`、`ref=null`（`spec/environments.md` §11.3、§11.4），不推进 `current_ref`，提案通道不写 `DEPLOY_DONE`；因此第 2、3 条恢复成功后，实际安装与账本一致，属于下文「(a) 部署未成功后的恢复」。

**回滚口径**：

- **(a) 部署未成功后的恢复**：账本记 `result=failed`，`current_ref` / `previous_ref` 不推进。自动回装失败时，人工执行回执给出的 `npm install -g <回滚制品绝对路径>`，在新 shell 复核 `--version` 等于 `previous_version`。恢复后实际安装就是部署前的版本，与账本未推进的 `current_ref` 一致（首次部署时 `current_ref` 为 null，部署前的手工安装本就不在账本中），不需要补记。
- **(b) 成功部署后回到旧版本**：只经 CLI 记账入口完成——`openlogos deploy --env test --rollback`（目标为账本 `previous_ref`，该提交须含本脚本），或 `openlogos deploy --env test --ref <含本脚本的提交>`。两者都执行目标版本自己的脚本，由 CLI 写账本、由脚本写回执。
- **不支持**把成功部署回退到早于本脚本的版本：首次部署的回滚制品来自账本之外的手工安装，没有可证明的 commit 身份，不能以 `deploy-done --env test --ref` 如实记账；此类需求以前向修复处理（部署一个含本脚本的修复提交）。**禁止直接编辑账本**。
- **(c) 成功落账后 smoke 失败**（delta r1 F1）：部署已成功、账本已推进，这不是「部署未成功」，**不得**手工回装回滚制品或其他旧包。处置：停止后续完成流程（不 archive），保留 smoke 结果、回执、部署日志与部署报告作为失败证据；回流修复后，以 `openlogos deploy --env test`（提案通道，部署修复提交）或 `openlogos deploy --env test --ref <含本脚本的修复提交>` 重新部署，再经授权重跑 `openlogos smoke --env test`，确认 `current_ref` 与实际安装一致后才继续。若 `previous_ref` 存在且含本脚本，也可经授权执行 `openlogos deploy --env test --rollback` 回到上一版，同样由 CLI 记账。
- **手工回装造成的偏离**：成功部署后若仍有人手工 `npm install -g` 回滚制品或其他包，环境与账本、回执不一致。执行者须在 `logos/resources/verify/deployment-report.md` 追加一节记录该偏离（时间、安装的制品与版本、原因），并尽快以 `openlogos deploy --env test --ref <含本脚本的提交>` 重新部署恢复一致。安装态 smoke 的身份核对能检出**可观测的偏离**——全局 `--version`、入口 realpath 或 `dist/index.js` 内容与回执不同；若手工安装的包在这三项上与回执记录的候选完全相同（例如重装同一版本、同一入口内容的包），smoke 无法证明安装来源，此时以部署报告中的记录为准。

### 六、回执

脚本在 ⑨ 以及失败分支（以同一原子替换方式）写 `logos/.openlogos-runtime/local-install/last-deploy.json`（单个 JSON 对象，整体重写；该目录已被 `.gitignore` 托管区块排除，不进 git）：

| 字段 | 类型 | 含义 |
|---|---|---|
| `deploy_id` | 字符串 | `OPENLOGOS_DEPLOY_ID` |
| `environment` | 字符串 | `OPENLOGOS_DEPLOY_ENV` |
| `ref` | 字符串 | `OPENLOGOS_DEPLOY_REF`（40 位 commit） |
| `candidate_version` | 字符串 \| null | 候选包版本；⑤ 之前失败为 null |
| `candidate_tarball` | 对象 \| null | `{path, sha256}`：保存的候选 tarball 绝对路径与 SHA-256 |
| `candidate_entry_sha256` | 字符串 \| null | 候选包内 `dist/index.js` 的 SHA-256 |
| `prefix` | 字符串 | `npm prefix -g` |
| `entry_realpath` | 字符串 \| null | ⑧ 复核时的全局入口 realpath；未到 ⑧ 为 null |
| `previous_version` | 字符串 \| null | 部署前全局版本；未安装为 null |
| `previous_entry_sha256` | 字符串 \| null | 部署前全局 `dist/index.js` 的 SHA-256 |
| `rollback_artifact` | 对象 \| null | `{path, sha256}`；部署前未全局安装为 null |
| `result` | `done` \| `failed` | 脚本结论 |
| `failed_step` | 字符串 \| null | 失败步骤编号（如 `④`、`⑨`） |
| `restored` | 布尔 | 自动回装且复核通过才为 true |
| `restore_error` | 字符串 \| null | 回装或复核失败的步骤与输出摘要 |
| `recorded_at` | 字符串 | ISO 8601 |

回执只是脚本侧证据，**不是**版本事实来源；环境当前版本以账本（`openlogos env show test`）为准。

### 七、部署后检查与 smoke

1. 读回执与 `openlogos env show test --format json`：`last_deploy.deploy_id` 等于回执 `deploy_id`，`last_deploy.result=done`、`last_deploy.mode=script`，`current_ref` 等于回执 `ref`。
2. 在新 shell 复核：`command -v openlogos` 的 realpath 等于回执 `entry_realpath`，`openlogos --version` 等于 `candidate_version`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`。
3. 本次改动了托管 Skill、guard 或指令模板的提案，按各自发布方案在**主工作树**执行 `openlogos sync` 并读回（脚本不执行 sync）。
4. 经授权执行 `openlogos smoke --env test`；安装态通用用例见 smoke 用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」，各提案自己的行为用例另列。

### 八、明确不做

- 脚本不运行 `npm test`、`npm run lint`（源码回归由部署前的 verify 负责）；不执行 `openlogos sync`；不升版、不改仓库内任何被跟踪文件。
- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不改写其他仓库（包括 runlogos）。
- 不为 `prod` 配置 `deploy`；不提供自动清理回滚制品与候选 tarball 的机制。

### 九、追溯

- 根规范：`spec/environments.md` §2.2、§11.2～§11.8。
- 场景：S42（script 方式）、S41（环境视图）。
- 测试：`core-S42-test-cases.md`「五、本仓本机测试环境部署脚本（local-install-deploy-script）」UT-S42-18～UT-S42-25、ST-S42-05～ST-S42-08；安装态 smoke：SMOKE-core-268～SMOKE-core-271。
- 来源提案：local-install-deploy-script（决策 C01～C04）。

## local-install-deploy-script 部署（本机测试环境首次脚本部署）

### 部署目标与授权边界

- **目标环境**：`test`（登记表 `proposal_default_env: test`，`source: policy`）。
- **授权来源**：用户 2026-10-16 对提案决策 C01 的回答「用新脚本部署 (Recommended)」（`category: deployment`, `source: user`）；全自动运行中以本次 `next --auto` 的 deliver-entry 门 `gate_auto_passed=true` 为执行依据。
- **版本**：本提案不改 CLI 与随包文件、不升版，部署安装的仍是 `cli/package.json` 声明的当前版本（计划时为 `0.16.6`），只是改由新脚本从本提案提交构建安装；这是脚本的首次真实运行，也是账本第一次记录 `test` 的 `current_ref`。
- 不含 `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；本次不需要 `openlogos sync`（未改托管 Skill、guard 与指令模板）。

### 部署步骤

1. 前置：本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS。
2. 在 `logos/environments.yaml` 的 `test` 环境写入「本机测试环境脚本部署」第二节的 `deploy` 配置；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
3. 执行 `openlogos deploy --env test`（提案通道），由 CLI 追加部署报告并写 `DEPLOY_DONE`。
4. 按「本机测试环境脚本部署」第七节第 1、2 条读回回执与账本，确认全局 `--version`、入口 realpath、`dist/index.js` 哈希等于 `candidate_entry_sha256`，并记录候选 tarball 与回滚制品的路径与 SHA-256。
5. 经授权执行 `openlogos smoke --env test`（SMOKE-core-268～SMOKE-core-271）。

### 失败处置与回滚

- 部署前登记表或 dry-run 失败：修正登记表或回流实现，不执行部署。
- 脚本失败：按「本机测试环境脚本部署」第五节处置；本次是首次部署，账本 `test` 无 `previous_ref`，恢复只走回滚制品（部署前的全局 `0.16.6`）这一条路径。
- smoke 失败：此时部署已成功落账（`DEPLOY_DONE` 已写、账本 `current_ref` 为本次提交），按「本机测试环境脚本部署」第五节「(c) 成功落账后 smoke 失败」处置——停止后续完成流程，保留失败证据，回流本提案修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。本次是首次部署，账本 `test` 没有 `previous_ref`，`--rollback` 不可用；**不得**手工 `npm install -g` 回执中的回滚制品（它来自账本之外的手工安装，回装会造成账本声明本次版本、实际却是旧包的不一致）。回滚制品只用于脚本失败时的恢复（第五节第 2 条）。

## OpenLogos 0.16.7 公开发布方案（npm / GitHub Release / 官网，含官网文档补齐）

### 部署目标与授权边界

把环境登记表与部署账本（来源提案 `environment-registry`、`fix-environment-registry-review-gaps`，功能规格 §2.93）、环境部署执行（`environment-deploy`，§2.94）、环境晋级与审批（`environment-promotion-approval`，§2.95）、提案默认部署环境（`proposal-default-environment`，§2.93.1、§2.93.6）作为 **0.16.7** 公开发布。用户执行 `npm install -g @miniidealab/openlogos` 时拿到这一版；GitHub Release、官网 `/releases` 与官网中英文文档站同步展示同一版本。

- **目标环境（生产，登记表 `prod`）**：npm registry 公网包 `@miniidealab/openlogos`（`dist-tags.latest`）；GitHub Release；Cloudflare Pages 官网 openlogos.ai（`/releases` 与文档站）。`prod` 未配置 `deploy`、`promote_from` 与 `require_approval`，本次不新增这些配置，部署不会停在审批或晋级。
- **目标环境（本地）**：本机 npm 全局（`/opt/homebrew`），从本地构建的 0.16.6 切换为 registry 上实际发布的版本。
- **发布链路**：与「OpenLogos 0.16.2 公开发布方案（npm / GitHub Release / 官网）」相同——推送 `v<V>` tag 后由 `.github/workflows/publish.yml` 依次执行测试构建、版本与 CHANGELOG 一致性校验并提取 Release 正文、`npm pack` → `npm publish --provenance`、`gh release create --latest`、官网 `generate:releases --strict` → build → 校验 latest → `wrangler pages deploy`。官网文档补齐与 `/releases` 同在这一次官网构建中上线，不另走「仅部署官网文档」的通道。本方案**不修改** `publish.yml` 与 `ci.yml`；计划时 `git log v0.16.0..HEAD -- .github/` 为空。
- **授权来源**：用户 2026-10-17「我决定把当前版本发布到公网和git还有npm,请帮我走标准流程,并且把相关文档发布到官网」，版本号 0.16.7、发布与文档合为一个提案、本提案一次性授权均在选项问答中确认（来源提案 `release-0-16-7` 决策 C01～C04）。
- **人类确认点的处理**：`git push origin master`、`git push origin v<V>`、档 C 中用本机 Cloudflare 凭据执行的 `wrangler pages deploy` 由决策 C04 一次性授权，由用户启动的 driver 执行；档 D 中的 `npm dist-tag` / `npm deprecate` 属发布后回滚，仍须用户另行确认。

**实际发布版本 V**：初始为 `0.16.7`。按下文档 B2 前滚时，V 改为前滚后的新 patch（如 `0.16.8`）。凡涉及安装、smoke、CHANGELOG 标题、英文摘要键、deprecate 与前滚目标的命令，一律以 V 为准；本节写成 `0.16.7` 的地方均是 V=0.16.7 时的取值。**回滚目标**为已公开的 `0.16.2`。

**与 0.16.3～0.16.6 的关系**：「OpenLogos 0.16.3 发布方案」至「OpenLogos 0.16.6 发布方案」都是本机全局发布，四个版本从未推送 tag、从未进入 npm（计划时 `npm view @miniidealab/openlogos@0.16.3`～`@0.16.6` 均返回 E404）。本机全局已装的 0.16.6 是本地构建，本提案改写 CHANGELOG 与官网后字节不同，原号公开会出现同号不同字节，因此跳到 0.16.7；跳号不违反 tag 不复用规则。这四节保留为本机发布的可追溯记录，本节不改写它们。

**本方案不做的事**：不给 `prod` 配置 `deploy` 或门禁；不调整 npm `old` dist-tag；不改写 0.16.3～0.16.6 的部署方案节、smoke 用例节与 runner；不改写其他仓库（包括 runlogos）。

### 发布前置与冻结事实

1. 本提案 delta 已 merge，`[code]` 切片实现完成，`openlogos verify` PASS。代码切片须已兑现：
   - `node cli/scripts/bump-version.mjs 0.16.7` 升版：`cli/package.json`、lockfile 根包、5 份 plugin manifest 与 `cli/src/lib/local-release-candidate.ts` 候选 / 回滚常量（候选为 V，回滚为 `0.16.2`），由生成器重算 `cli/asset-manifest.json`；禁止手改 manifest（发布前检查通则第 4 条）；
   - CHANGELOG 新增 `## [0.16.7]` 公开发布条目：面向从 0.16.2 升级的用户，汇总 0.16.3～0.16.6 的 Added / Changed / Fixed 与升级提示，含「从 0.16.2 升级」指引，日期为实际发布日，正文不含「未发布到 npm」；
   - CHANGELOG `## [0.16.3]`～`## [0.16.6]` 只在首行「本机全局发布（未发布到 npm）」后补「内容并入 0.16.7」，其他版本条目逐字不改；
   - `website/src/data/release-summaries-en.mjs` 新增 `'0.16.7'` 英文摘要；
   - 官网中英文文档：新增 `cli/env`、`cli/deploy`、`cli/approve`、`specs/environments` 四页，修订提案「变更范围」列出的既有页面，`website/astro.config.mjs` 侧边栏同步；
   - 新增 `scripts/smoke-public-release-0-16-7.js`（覆盖 SMOKE-core-272～279）；既有 runner 不改。
2. **冻结公网与本地现状**，写入部署记录（实际值在部署前重新读取，不在脚本中硬编码）：
   - npm：`npm view @miniidealab/openlogos dist-tags --json`，计划时 `latest=0.16.2`、`old=0.9.8`；并确认 `@0.16.3`～`@0.16.7` 的 `npm view … version` 均返回 E404；
   - git：`git rev-parse HEAD` 与 `origin/master`，以及超前提交数（计划时超前 10 个：`df0cb39`～`6d79d54`，另加本提案的提交）；`git ls-remote --tags origin 'v0.16.*'` 只含 `v0.16.0`、`v0.16.2`；
   - 本机全局：`command -v openlogos`、入口 realpath、`npm prefix -g`、`openlogos --version`，计划时为本地构建的 `0.16.6`；
   - 环境：`openlogos env list --format json`，计划时 `proposal_default_env=test`，`test` 的 `current_ref` 为 `0235570…`，`prod` 的 `current_ref` 为 null。
3. **本机回滚制品**：沿用已冻结的 `cli/rollback/miniidealab-openlogos-0.16.2.tgz`（2,574,234 字节，SHA-256 `ceb8c0403cbdfbbe4764ad79f405a1d7bb884a930665478957ec1ef77008f3b5`，见部署记录「release-0-16-2」）。部署前复核文件存在且 SHA-256 一致；不一致即停止。
4. **版本身份复核**：`cli/package.json`、lockfile 根包、`cli/asset-manifest.json`、5 份 plugin manifest 与 `local-release-candidate.ts` 候选常量均为 V；若需前滚（档 B2），只用 `node cli/scripts/bump-version.mjs <V>`。

### 推 tag 前的四道门（依次全过才可推 tag）

**官网构建环境前提**：与「OpenLogos 0.16.0 公开发布方案」相同——凡执行官网 `generate:releases` / `build` 的环境须 Node `>=22.12.0`，并具备 Python 3 与 `fonttools`、`brotli`（宿主 python 缺 `fontTools` 时在已有 venv 中执行）；CLI 测试、构建与打包按 `publish.yml` 在 Node 20 执行。不满足前提时停止并如实报告，不得跳过官网步骤。

**门 ①：本地全绿。** `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build` 全绿；`cd website && npm ci && npm run build` 可构建（记录 `node --version` 与 `python3 -c "import fontTools, brotli"` 结果），构建产物中存在中英文 `cli/env`、`cli/deploy`、`cli/approve`、`specs/environments` 四页。

**门 ②：Linux 干净克隆预演。** 对同一待发布提交 `git clone`（只含已跟踪文件），分两个容器阶段按 `publish.yml` 同序复跑，两阶段使用同一提交号。

- **阶段一（docker `node:20`）**：
  - 容器环境：以**非 root 用户**执行全部步骤；容器内具备 `sqlite3` 与 `cc`（C 编译器）。缺任一项即停止并补齐环境，不得以「用例被 skip」通过本门。
  - 步骤：
    1. `cd cli && npm ci && npm test && npm run build`；
    2. 版本一致性校验：`cli/package.json`、`plugin/.claude-plugin/plugin.json` 与 `CHANGELOG.md` 的 `## [V]` 一致，按 `publish.yml` 同规则提取的 Release 正文非空且不含「未发布到 npm」；
    3. `npm pack` 并核对：包内 `dist/**/*.js` 均有同名 `cli/src/**/*.ts` 源文件；asset-manifest 经 `validateAssetManifest` 自洽；包内含 `dist/commands/env.js`、`dist/commands/deploy.js`、`dist/commands/approve.js`、`dist/commands/deploy-done.js` 与 `dist/lib/deployment-ledger.js`；
    4. `npm run lint` 与 `npx tsc --noEmit`（`ci.yml` 口径）。
  - **环境能力用例必须实际执行**：以克隆内 OpenLogos reporter 写出的 `logos/resources/verify/test-results.jsonl` 为准，`core-S41-test-cases.md`、`core-S42-test-cases.md`、`core-S43-test-cases.md` 中登记的每个 UT / ST ID 都有记录且 `status` 为 `pass`。任一缺记录、为 `skip` 或 `fail` 即门 ② 失败——script 方式部署依赖隔离工作树与子进程、审批写入依赖并发去重，能力探测导致的 skip 不能证明公网包在 Linux 上可用。
- **阶段二（docker `node:22.12.0`）**：安装 Python 3 与 `fonttools`、`brotli`；`cd website && npm ci && npm run build`。无法使用该容器时可在满足前提的宿主机补跑，并在部署记录写明原因。

任一失败即不推送。预演证据写入部署记录：两阶段的镜像摘要（或宿主机说明）、执行用户 uid、`node --version`、提交号、各步退出码；阶段一另记 `sqlite3 --version` 与 `cc --version`、`npm pack` 文件清单与 SHA-256、上述 S41 / S42 / S43 用例 ID 的 reporter 记录摘要，以及全量用例中 `skip` 记录的 ID 清单。

**门 ③：GitHub CI 双 job 全绿。** `git push origin master` 后，等待 `ci.yml` 的 `Lint & Test` 与 `Windows regression` 两个 job 均为 success，记录 run id。任一失败不推 tag。与本次改动无关的已知偶发超时（如全量负载下 10 秒用例超时），可对同一提交重跑一次 CI 并在部署记录写明；S41 / S42 / S43 相关用例失败一律停止发布，另立修复提案。

**门 ④：发布凭据。** 先 `gh auth switch --user miniidealab`（`bergkampzhang` 无权读取 secrets），执行 `gh secret list`，确认 `NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 均已配置（只查存在性，不读值）；发布全部完成后切回 `bergkampzhang`。档 C 恢复路径已在 0.16.0 与 0.16.2 发布中实际执行过，`publish.yml` 自 0.16.0 起未改，本次不重复演练；若部署前 `git log v0.16.0..HEAD -- .github/workflows/publish.yml` 非空，则须按 0.16.0 方案「档 C 恢复演练」重做。

### tag 驱动发布与监视

1. 在门 ③ 通过的同一提交上创建 annotated tag `v<V>` 并推送（不可逆）。
2. 用 `gh run watch` 监视 `publish.yml` 的本次 run，记录 run id 与各步结论。
3. **成功判据（二选一）**：原 run 全步骤 success；或原 run 的 `Publish` 步骤 success 记录 + 档 C 受控补做的逐步证据（不得把补做后的状态描述为原 run 全绿）。两种情况都必须满足下文 smoke（SMOKE-core-272～279 与复用用例）全部通过，且 npm、GitHub Release、官网三处同源于 V。
4. **预期的 registry 处理延迟**：npm 发布后几分钟内 registry 可能查不到新版本，`publish.yml` 的官网 latest 校验可能因此失败。此时 registry 已有 V，按档 C 受控补做官网，禁止重跑原 run 或其 job。

### 失败处置与回滚（按发布阶段分档）

沿用「OpenLogos 0.16.0 公开发布方案」的分档与判据（registry 是否已有 V 以 `npm view @miniidealab/openlogos@<V> version` 是否返回 E404 为准；已推送的 tag 一律保留，不删除、不重打），差异仅在版本与回滚目标：

| 档 | 时点 | 处置 |
|---|---|---|
| A | 推 tag 前任一门失败 | 不推 tag；修复后重走全部四道门。需要改 CLI 代码的修复另立提案，本提案停在部署前；只涉及本提案自身产物（发布说明、英文摘要、官网文档、smoke runner）的修正在本提案内完成并重新 verify |
| B1 | 已推 `v<V>`、registry 无 V；同一冻结提交上的外部瞬态失败 | 只允许 `gh run rerun <run-id>`；重跑前再次确认 registry 无 V |
| B2 | 已推 `v<V>`、registry 无 V；修复需要改文件 | 保留失败 tag；`bump-version.mjs` 递增 patch 作为新 V（0.16.7 失败时为 `0.16.8`），CHANGELOG 节标题、英文摘要键、smoke 与安装目标跟随新 V，并在 `## [0.16.7]` 节注明「v0.16.7 tag 发布失败，未发布到 npm」；重新通过四道门后推新 tag |
| C | registry 已有 V，后续步骤失败 | 按 0.16.0 方案「档 C 受控补做」执行：先以 provenance 核对 registry 身份（`resolvedDependencies[0]` 指向 `refs/tags/v<V>`，`digest.gitCommit` 等于 tag 提交）并取得 registry tarball；Release 先 view 后 create / upload；官网在 `v<V>` 提交上 `npm ci` → `generate:releases -- --strict` → build → 校验 latest=V → `wrangler pages deploy`。**禁止**重跑原 run 或其 job |
| D | 发布完成后发现严重缺陷 | `npm dist-tag add @miniidealab/openlogos@0.16.2 latest`；`npm deprecate @miniidealab/openlogos@<V> "<原因>"`；`gh release edit v<V> --latest=false`；Cloudflare Pages 控制台回滚到上一部署；本机全局回装 `cli/rollback/miniidealab-openlogos-0.16.2.tgz`（绝对路径）；另立修复提案后前滚下一 patch。只有官网文档有误时不动 npm，修正文档后经官网部署前滚 |

### 发布后同步与环境账本落标

1. 在满足官网构建环境前提的本地环境执行 `cd website && npm run generate:releases -- --strict`，更新 `website/src/data/releases.json`（`latestVersion` 等于 V），作为「同步官网发布资源」提交入库；推送该提交属于 `git push origin master`。registry 刚发布后若 `latestVersion` 尚未等于 V，等待后重试生成，不得手改。
2. **本机全局切换**（决策 C08）：`npm install -g @miniidealab/openlogos@<V>`（从 registry 安装，不得安装未进入 registry 的版本号）。新 shell 复核：入口 realpath 在全局包目录内且非链接；`openlogos --version` 等于 V；包内 asset-manifest 版本等于 V 且自洽；全局包与 `npm pack @miniidealab/openlogos@<V>` 所得 tarball 逐文件一致。失败即以绝对路径回装 `cli/rollback/miniidealab-openlogos-0.16.2.tgz`。本次切换**不经** `openlogos deploy --env test`（`scripts/deploy-local.mjs` 从提交构建本地 tarball，与 registry 字节不同源），因此不向 `test` 环境追加账本记录；部署记录写明 `test` 的 `current_ref` 仍为切换前的值及原因。下一次 `openlogos deploy --env test` 会以本地构建覆盖这次的 registry 安装。
3. 复核随包 guard 模板（全局包内 `claude-plugin-template/bin/guard-check`）与本仓托管副本 `.claude/openlogos/bin/guard-check` 的 SHA-256：一致则不在本仓执行 `openlogos sync`；不一致时执行 sync 并读回核对。
4. 写部署记录 `logos/resources/verify/deployment-report.md` 新一节，标题行形如 `# 部署报告：release-0-16-7 / OpenLogos <V> 公开发布（<日期>）`，节首给出供 smoke runner 读取的两行：`public_release_version: <V>` 与 `public_release_commit: <tag 提交完整 SHA>`。正文分开记录：
   - 冻结事实（含 0.16.2 回滚制品 SHA-256 复核）；
   - 预演证据（门 ①②，含 S41 / S42 / S43 用例实际执行记录与官网新页构建结果）；
   - CI 证据（门 ③）；
   - 凭据证据（门 ④）；
   - 公网制品证据（publish run、registry 身份与 tarball SHA-256、Release、官网 `/releases` 与文档新页）；
   - 本机切换证据（含 `test` 账本未追加的说明）。

   末尾写明「runlogos 需由用户授权后自行升级全局 CLI 才会获得环境能力的公网版本」。
5. **环境账本落标**（决策 C07）：部署记录写出后，执行 `openlogos deploy-done --env prod --ref v<V>`，写入 `DEPLOY_DONE`（`environment=prod`、`ref` 为 tag 提交）与 `prod` 的账本记录；`prod` 未配置门禁，不会报 `DEPLOY_DONE_GATED_ENV`。之后以 `openlogos smoke --env prod` 进入 smoke。

### smoke 环境证据

- `openlogos smoke --env prod` 以 `OPENLOGOS_SMOKE_ENV=prod` 运行 `node scripts/run-smoke.js`；本次 runner 的结果行写 `target_environment=prod`。
- 其他 runner 在本提案窗口外只写 skip 记录，且 skip 记录不声明 `target_environment`，环境证据可能因此判为 `missing`、`verified=false`。这不改变门禁结论，也不构成失败；部署记录如实写出 `env_evidence` 与 `verified` 的实际值。
- 门禁以 SMOKE-core-272～279 及复用用例的结果为准；有非 platform-unavailable 的 skip 时不得写 `SMOKE_PASS`。

### 数据与兼容

- 无数据迁移。登记表、部署账本、审批记录与 `DEPLOY_DONE` 的格式不变。
- 从 0.16.2 升级的用户：更新全局 CLI 并在各项目执行 `openlogos sync`（随包 guard 新增受限命令 `openlogos approve` 与带 `--force-promote` 的 `openlogos deploy`）。环境能力是 opt-in：项目没有 `logos/environments.yaml` 时 `deploy-done`、`smoke`、`status` 的输出与退出码不变。已显式配置 `guard.exempt` 的项目不会自动获得 `logos/environments.yaml` 的内置默认豁免。该说明写入 CHANGELOG `## [V]`。
- 本机曾装过 0.16.3～0.16.6 的环境：升级到 V 后无需额外处理，已写入的账本与审批记录照常读取。

### 追溯

- 来源提案：release-0-16-7（决策 C01～C10）；能力来源 environment-registry、fix-environment-registry-review-gaps（功能规格 §2.93）、environment-deploy（§2.94）、environment-promotion-approval（§2.95）、proposal-default-environment（§2.93.1、§2.93.6）；根规范 `spec/environments.md`。
- 本文件：「OpenLogos 0.16.0 公开发布方案（npm / GitHub Release / 官网）」（链路、官网构建环境前提、档 C 受控补做细则与恢复演练）；「OpenLogos 0.16.2 公开发布方案（npm / GitHub Release / 官网）」（四道门结构与发布后同步）；「OpenLogos 0.16.3 发布方案」至「OpenLogos 0.16.6 发布方案」（本机全局发布记录）；「发布前检查通则：环境事实不入 verify 期断言」。
- 资源索引：`logos/logos-project.yaml` 标准发布流程 failure_diagnostics（禁止复用失败 tag）。
- 测试：门 ② 的环境能力用例 `core-S41-test-cases.md`、`core-S42-test-cases.md`、`core-S43-test-cases.md`。
- smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.7 公开发布 smoke（SMOKE-core-272～279）」，并复用 SMOKE-core-01 / 02 / 04 / 07 / 08 / 15 / 21。

## OpenLogos 0.16.8 本机测试环境发布（module-scoped-verify）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、`openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

把按模块限定 verify 范围（来源提案 `module-scoped-verify`，功能规格 §2.96）装进本机全局安装态，供 runlogos Team 版在同一仓库中按模块验收。新行为只在全局 `openlogos` 升级后才对各项目生效。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，来源提案决策 C03，`source: policy`）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告并写 `DEPLOY_DONE`。
- **授权**：半自动模式逐次由用户明确授权；`next --auto` 模式以本次 deliver-entry 门的 `gate_auto_passed=true` 为执行依据。`test` 未配置 `promote_from` / `require_approval`，不涉及晋级与审批门禁。
- **版本号边界**：0.16.8 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；公开发布另立 release 提案。不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.7`，即已公开发布的 `@miniidealab/openlogos@0.16.7`），候选为下一 patch `0.16.8`；执行 `npm view @miniidealab/openlogos@0.16.8 version`，应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
3. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.8`，由脚本一次更新全部版本载体，并调用既有生成器重算 `cli/asset-manifest.json`，**禁止手改** manifest。脚本会把 `cli/src/lib/local-release-candidate.ts` 的回滚版本设为升版前版本，应为 `0.16.7`。不符时改为 `0.16.7`，并在部署记录说明。
4. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.8]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目。各小节内容：
   - **Added**：`modules[].paths`、`verify.modules.<id>`、`openlogos verify --all`、verify JSON `scope` 与 `pre_run.commands[].modules`、`OPENLOGOS_VERIFY_MODULES`、guard `baseRef`。
   - **Changed**：多模块项目在至少一个模块声明 `paths` 时按范围 M 执行与核对；回落全量的条件。
   - **升级提示**：未声明任何 `paths` 的项目与单模块项目行为不变；升级前创建的提案没有 `baseRef`，在已启用模块范围的项目中回落全量。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括 `core-S13-test-cases.md` 中「S13 按模块限定 verify 范围测试」的 UT-S13-104～UT-S13-121 与 ST-S13-27～ST-S13-32，以及既有 S13 全部用例，用来证明未启用模块范围的项目零回归。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 为 `0.16.8`；
   - 入口 realpath 等于回执 `entry_realpath`；
   - 全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256。

   回滚制品由脚本第 ③ 步从当前全局安装打包，计划时应为 registry 上的 `0.16.7`。
2. **本仓 sync**：本次改动随包规范（`spec/logos-project.md`、`spec/test-results.md`、`spec/test-slice-manifest.md`、`spec/cli-json-output.md`、`spec/change-management.md`、`spec/logos.config.schema.json`、`spec/schema/verify.schema.json`）。在主工作树执行一次 `openlogos sync` 并读回：`logos/spec/` 下这些规范的托管副本与全局包内同名文件逐字节一致。sync 产生的托管文件变化随部署记录一起由流程提交，不 push。
3. **账本与实际安装重新一致**：0.16.7 公开发布时，本机全局是从 registry 安装的，没有经过 `openlogos deploy --env test`。因此部署前账本 `test.current_ref` 仍是 0.16.6 的本地构建提交（`02355709cf742bfe095124ca2e285437f6153694`），与实际安装的 0.16.7 不一致（见部署记录「release-0-16-7」第九节）。本次部署成功后，账本 `current_ref` 推进到本次提交，与实际安装重新一致。部署记录写明部署前的这一偏离与本次的恢复。
4. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.8 按模块限定 verify 范围安装态 smoke（SMOKE-core-280～284）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是 **0.16.7**，处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装第 ③ 步的回滚制品（计划时为 registry 0.16.7），复核 `--version` 为 `0.16.7`；账本记 `result=failed`，不推进。
- **成功部署后要回到 0.16.7**：执行 `openlogos deploy --env test --ref v0.16.7`。`v0.16.7` 指向 `3d851a71a17c86d081ce9d69adf2ea88331a94fe`，该提交含 `scripts/deploy-local.mjs`。
  - **不得**用 `openlogos deploy --env test --rollback`：此时账本 `previous_ref` 是部署前的 `02355709…`（0.16.6 本地构建），`--rollback` 会回到 0.16.6 而不是 0.16.7。
  - 回到 0.16.7 后，若已执行本仓 sync，用 0.16.7 再执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- **成功落账后 smoke 失败**：按通用方案第五节「(c)」处置：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移，账本与结果账本格式不变。guard 新增的 `baseRef` 是可选字段：回到 0.16.7 后，0.16.7 不读取它，行为不受影响。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令（含 `openlogos sync`）。
- 不为本仓的 `logos-project.yaml` 声明 `modules[].paths`：本仓是单模块项目，模块范围在本仓不启用。

### 追溯

- 功能规格：§2.96。
- 根规范：`spec/logos-project.md`「paths 模块字段」；`spec/test-results.md`「按模块限定 verify 范围的运行约定」；`spec/test-slice-manifest.md` §7.1；`spec/cli-json-output.md`「verify `scope` 按模块限定范围字段」；`spec/change-management.md`「guard 文件记录提案起点 baseRef」；`spec/logos.config.schema.json`（`verify.modules`）；`spec/schema/verify.schema.json`（`$defs.verifyScope`）。
- 场景：S13「按模块限定范围的 verify」。
- 测试：UT-S13-104～UT-S13-121、ST-S13-27～ST-S13-32；安装态 smoke：SMOKE-core-280～SMOKE-core-284，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 来源提案：module-scoped-verify（决策 C01～C03）。

## OpenLogos 0.16.9 本机测试环境发布（module-lifecycle-guard）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓与 runlogos 仓库的 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

把 guard 按模块生命周期判定（来源提案 `module-lifecycle-guard`，功能规格 §2.97）装进本机全局安装态，并同步到使用仓库，使 runlogos 的 initial 模块 `team` 从 Phase 2 起不再需要立提案。新行为只在全局 `openlogos` 升级、且使用仓库执行 `openlogos sync` 更新托管 guard 副本与托管指令后才生效。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，来源提案决策 C03，`source: policy`）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告并写 `DEPLOY_DONE`。
- **授权**：半自动模式逐次由用户明确授权；`next --auto` 模式以本次 deliver-entry 门的 `gate_auto_passed=true` 为执行依据。`test` 未配置 `promote_from` / `require_approval`，不涉及晋级与审批门禁。
- **版本号边界**：0.16.9 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；公开发布另立 release 提案。
- **其他仓库**：本次唯一被改写的其他仓库是 runlogos，且只在其项目根执行一次 `openlogos sync`（来源提案 defaults）。不在 runlogos 执行其他命令，不替 runlogos 提交或推送。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.8`，即 module-scoped-verify 的本机全局版本，未发布到 npm），候选为下一 patch `0.16.9`；执行 `npm view @miniidealab/openlogos@0.16.9 version`，应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
3. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.9`，由脚本一次更新全部版本载体，并调用既有生成器重算 `cli/asset-manifest.json`，**禁止手改** manifest。脚本会把 `cli/src/lib/local-release-candidate.ts` 的回滚版本设为升版前版本，应为 `0.16.8`（当前本机全局安装的版本，回滚制品由此打包）。不符时改为 `0.16.8`，并在部署记录说明。
4. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.9]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目。各小节内容：
   - **Changed**：guard 在混合生命周期项目中按文件归属的模块生命周期判定（前缀规格、API 规格按场景、`paths` 代码）；五个宿主、事后检查引擎与 SessionStart 同判；AGENTS.md / CLAUDE.md、宿主指令段与 Cursor policy 的变更管理条款按模块限定。
   - **Added**：共享测试向量 `plugin/test-vectors/guard-module-lifecycle.json`。
   - **升级提示**：全部 initial 与没有 initial 模块的项目行为不变；混合生命周期项目需在升级后执行 `openlogos sync`，项目内的 guard 副本与托管指令才会更新。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括 `core-S09-test-cases.md` 中「S09 guard 按模块生命周期判定测试」的 UT-S09-467～UT-S09-480 与 ST-S09-206～ST-S09-209，以及既有 S09 guard 全部用例（含「S09 guard 按版本控制内容判定测试」与共享向量 `plugin/test-vectors/guard-protected.json`），用来证明全 initial 与全 launched 项目零回归。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 为 `0.16.9`；
   - 入口 realpath 等于回执 `entry_realpath`；
   - 全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256。

   回滚制品由脚本第 ③ 步从当前全局安装打包，计划时应为本机全局的 `0.16.8`。部署前账本 `test.current_ref` 为 `ef5e0db175e3d68bc567880e8093c03b7e24a030`（0.16.8），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：本次改动随包规范（`spec/pretooluse-guard.md`、`spec/agents-md.md`、`spec/logos-project.md`）与托管 guard（`plugin/bin/guard-check`、`plugin/bin/guard-post-check.cjs`、`plugin/bin/openlogos-phase`、共享测试向量）。在主工作树执行一次 `openlogos sync` 并读回：
   - `.claude/openlogos/bin/guard-check` 与全局包内 `claude-plugin-template/bin/guard-check` 逐字节一致；
   - `logos/spec/` 下上述规范的托管副本与全局包内同名文件逐字节一致；
   - 本仓是单模块（`core`，launched）项目，AGENTS.md / CLAUDE.md 托管段的变更管理条款与 sync 前逐字节一致。

   sync 产生的托管文件变化随部署记录一起由流程提交，不 push。若 sync 再次向 `.claude/settings.json` 追加重复的 SessionStart 条目（0.16.8 部署时观察到的已知缺陷），按 0.16.8 部署记录同样还原该重复条目，并在部署记录写明。
3. **runlogos 仓库 sync**：在 runlogos 项目根执行一次 `openlogos sync`，读回：
   - `.claude/openlogos/bin/guard-check` 与全局包内同名文件逐字节一致；
   - AGENTS.md / CLAUDE.md 托管段对 `team` 模块按 initial 给出免提案条款（`team-` 前缀规格；`team` 的 `paths`，未声明时写明代码仍需提案），且不再含覆盖 `team` 的全局禁令（不加限定的「无 guard 文件 → 禁止修改任何源代码」与「存在任何 launched 模块 → 必须先创建变更提案」）。

   runlogos 中 sync 产生的变更**不由本流程提交**；部署记录列出变更文件清单与读回结果，由用户在 runlogos 仓库自行处理。同样记录是否出现重复 SessionStart 条目，但不在 runlogos 中还原或修改任何文件。
4. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.9 guard 按模块生命周期判定安装态 smoke（SMOKE-core-285～288）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是 **0.16.8**，处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装第 ③ 步的回滚制品（计划时为本机全局 0.16.8），复核 `--version` 为 `0.16.8`；账本记 `result=failed`，不推进。
- **成功部署后要回到 0.16.8**：执行 `openlogos deploy --env test --rollback`，账本 `previous_ref` 为 `ef5e0db…`（0.16.8 的部署提交），该提交含 `scripts/deploy-local.mjs`。回到 0.16.8 后，用 0.16.8 在本仓与 runlogos 仓库各执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件（runlogos 由用户处理）。
- **成功落账后 smoke 失败**：按通用方案第五节「(c)」处置：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- **runlogos sync 失败或读回不符**：不影响本仓部署结论的判定顺序——先按上条判断 smoke；读回不符（托管 guard 与全局包不一致、指令仍含覆盖 `team` 的全局禁令）视为本次部署后检查失败，回流本提案。
- 本次无数据迁移，账本与结果账本格式不变；`logos-project.yaml` 字段只读，回到 0.16.8 不需要任何数据处理。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 除在 runlogos 项目根执行一次 `openlogos sync` 外，不改写其他仓库，不替 runlogos 提交。
- 不为本仓 `logos-project.yaml` 新增模块或改动 `lifecycle` / `paths`。

### 追溯

- 功能规格：§2.97。
- 根规范：`spec/pretooluse-guard.md`「按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）」；`spec/agents-md.md`「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」；`spec/logos-project.md` §modules、§scenarios。
- 场景：S09「S09-H 混合生命周期项目中 initial 模块免提案写入」。
- 测试：UT-S09-467～UT-S09-480、ST-S09-206～ST-S09-209；安装态 smoke：SMOKE-core-285～SMOKE-core-288，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 来源提案：module-lifecycle-guard（决策 C01～C03）。

## OpenLogos 0.16.10 本机测试环境发布（module-scoped-env-smoke）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

把按模块区分环境与 smoke（来源提案 `module-scoped-env-smoke`，功能规格 §2.98）装进本机全局安装态，供 runlogos 为 Team 版创建环境登记表、声明 `deployment_gates.team.environments` 并配置 `smoke.modules.team`。新行为只在全局 `openlogos` 升级后才对各项目生效。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，来源提案决策 C02，`source: policy`）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告并写 `DEPLOY_DONE`。
- **授权**：半自动模式逐次由用户明确授权；`next --auto` 模式以本次 deliver-entry 门的 `gate_auto_passed=true` 为执行依据。`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.10 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；公开发布另立 release 提案。不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。
- **本仓不受新行为影响**：openlogos 本仓是单模块项目，按模块区分不启用（`spec/environments.md` §14.1），部署与 smoke 行为与 0.16.9 一致（`next --auto` 带 `--env` 除外）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.9`，即 module-lifecycle-guard 的本机全局版本，未发布到 npm），候选为下一 patch `0.16.10`；执行 `npm view @miniidealab/openlogos@0.16.10 version`，应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
3. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.10`，由脚本一次更新全部版本载体并调用既有生成器重算 `cli/asset-manifest.json`，**禁止手改** manifest。脚本会把 `cli/src/lib/local-release-candidate.ts` 的回滚版本设为升版前版本，应为 `0.16.9`；不符时改为 `0.16.9`，并在部署记录说明。
4. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.10]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：`smoke.modules.<id>`；smoke JSON 顶层 `scope`；`env list` / `env show` 条目 `modules`；错误码 `ENV_MODULE_MISMATCH`；警告 `smoke_module_unknown`；`OPENLOGOS_SMOKE_MODULE`。
   - **Changed**：多模块项目在有模块声明 `deployment_gates.<module>.environments` 或配置 `smoke.modules` 时按模块区分 deploy-done / smoke / deploy；未声明环境的模块按无登记表处理；环境引用失效时运行命令拒绝（`ENV_GATE_REFERENCE_UNKNOWN`）；版本上下文 smoke 不读写活跃提案标记。
   - **Fixed**：`next --auto` 的 smoke 命令在 `DEPLOY_DONE` 记录了环境时带 `--env <environment>`。
   - **升级提示**：单模块项目，以及没有任何模块声明环境且没有 `smoke.modules` 的多模块项目，行为不变。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括本提案新增的 UT-S41-24 起、ST-S41-07 起、UT-S19-74 起、ST-S19-30 起、UT-S21-20 起、UT-S42-26 起，以及既有 S41、S19、S21、S42、S28（next）全部用例，用来证明未启用项目零回归。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：全局 `--version` 为 `0.16.10`；入口 realpath 等于回执 `entry_realpath`；全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；记录候选 tarball 与回滚制品的路径与 SHA-256。回滚制品由脚本第 ③ 步从当前全局安装打包，计划时应为本机全局的 `0.16.9`；部署前账本 `test.current_ref` 为 `9df66b44efce20e7619d51441015bb3aee63f680`（0.16.9），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：本次改动随包规范（`spec/environments.md`、`spec/cli-json-output.md`、`spec/test-results.md`、`spec/logos.config.schema.json`）与 Skill（change-writer、deployment-designer）。在主工作树执行一次 `openlogos sync` 并读回：`logos/spec/` 下这些规范与 `logos/skills/` 下这两个 Skill 的托管副本与全局包内同名文件逐字节一致；本仓 AGENTS.md / CLAUDE.md 与 sync 前逐字节一致。sync 产生的托管文件变化随部署记录一起由流程提交，不 push。若 sync 再次向 `.claude/settings.json` 追加重复的 SessionStart 条目（已知缺陷），按前两版部署记录同样还原并记录。
3. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.10 按模块区分环境与 smoke 安装态 smoke（SMOKE-core-289 起）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是 **0.16.9**，处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装第 ③ 步的回滚制品（计划时为本机全局 0.16.9），复核 `--version` 为 `0.16.9`；账本记 `result=failed`，不推进。
- **成功部署后要回到 0.16.9**：执行 `openlogos deploy --env test --rollback`，账本 `previous_ref` 为 `9df66b4…`（0.16.9 的部署提交），该提交含 `scripts/deploy-local.mjs`。回到 0.16.9 后，用 0.16.9 在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- **成功落账后 smoke 失败**：按通用方案第五节「(c)」处置：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：新增配置字段全部可选，登记表、`DEPLOY_DONE`、账本与结果文件格式不变；回到 0.16.9 后 0.16.9 忽略 `smoke.modules` 等新字段。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令；runlogos 由用户在升级全局 CLI 后自行创建登记表与配置。
- 不为本仓声明 `deployment_gates` 或 `smoke.modules`：本仓是单模块项目，按模块区分不启用。

### 追溯

- 功能规格：§2.98。
- 根规范：`spec/environments.md` §2.3、§8、§14；`spec/cli-json-output.md`「smoke / env / next 按模块区分增量」；`spec/test-results.md`「按模块限定 smoke 范围的运行约定」；`spec/logos.config.schema.json`（`smoke.modules`）。
- 场景：S41、S19、S21、S42 各自的按模块子场景。
- 测试：UT-S41-24 起、ST-S41-07 起、UT-S19-74 起、ST-S19-30 起、UT-S21-20 起、UT-S42-26 起；安装态 smoke：SMOKE-core-289 起，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 来源提案：module-scoped-env-smoke（决策 C01、C02）。

## OpenLogos 0.16.11 本机测试环境发布（smoke-scope-isolated-modules）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

把独立 smoke 模块的应覆盖集合规则（来源提案 `smoke-scope-isolated-modules`，决策 C01、proposal-r1 F1，功能规格 §2.98.6）装进本机全局安装态。runlogos 的 Team（`smoke.modules.team.command` 已配置）需要它才能执行 `openlogos smoke --env team-prod`，而不被不带前缀的 core 发布 smoke 拖成 uncovered。新行为只在全局 `openlogos` 升级后才对各项目生效。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，来源提案决策 C02，`source: policy`）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。提案通道已完成受控落标，部署成功后**不再**另行执行 `openlogos deploy-done`，否则会生成新的 deploy_id 和不带 ref 的账本记录，覆盖本次部署身份。
- **授权**：半自动模式逐次由用户明确授权；`next --auto` 模式以本次 deliver-entry 门的 `gate_auto_passed=true` 为执行依据。`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.11 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；公开发布另立 release 提案。不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。
- **本仓不受新行为影响**：openlogos 本仓是单模块项目，按模块区分不启用（`spec/environments.md` §14.1），部署与 smoke 行为与 0.16.10 一致。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：`openlogos deploy` 部署的是 HEAD。部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净；未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。若 `VERIFY_PASS` 早于代码评审的修复，须在部署记录写明修复后全量 `npm test` 的结果。
3. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.10`（module-scoped-env-smoke 的本机全局版本，未发布到 npm）。候选为下一 patch `0.16.11`，执行 `npm view @miniidealab/openlogos@0.16.11 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.11`，由脚本一次更新全部版本载体，并调用既有生成器重算 `cli/asset-manifest.json`，**禁止手改** manifest。脚本会把 `cli/src/lib/local-release-candidate.ts` 的回滚版本设为升版前版本，应为 `0.16.10`；不符时改为 `0.16.10`，并在部署记录说明。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.11]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Changed**：按模块 smoke 的应覆盖集合区分独立 smoke 模块。在 `smoke.modules.<id>` 中显式配置了非空 `command` 的已登记模块只覆盖自己前缀的规格；其他模块覆盖全部规格，只扣除其他独立模块前缀的规格。不带前缀的规格只计入非独立模块；只配置路径覆盖的模块不是独立模块。`scope.reasons` 新增取值 `isolated_module`。
   - **升级提示**：独立模块自己的 smoke 规格须带模块前缀。单模块项目行为不变；已启用按模块区分但没有任何模块配置独立 `command` 的项目，每个模块的应覆盖范围扩大为全部规格，没有任何模块的范围缩小，原先被忽略的其他模块用例结果会参与覆盖与失败判定。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括本提案新增的 UT-S19-83 起、ST-S19-32 起，按新规则修订的 UT-S19-74、UT-S19-76、ST-S19-30，以及既有 S41、S19、S21、S42 全部用例。它们证明未启用按模块区分的项目零回归；已启用但无独立模块的项目覆盖范围扩大为全部规格，没有任何模块范围缩小（UT-S19-87、SMOKE-core-297 ②，delta-r1 F1），不按旧版等值验收。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 为 `0.16.11`；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256；回滚制品由脚本第 ③ 步从当前全局安装打包，计划时应为本机全局的 `0.16.10`；
   - 部署前账本 `test.current_ref` 为 `dc25e54cf7067581634321d96ef5933b880becac`（0.16.10），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：本次改动随包规范（`spec/environments.md`、`spec/test-results.md`）。在主工作树执行一次 `openlogos sync` 并读回：
   - `logos/spec/` 下这两份规范的托管副本与全局包内同名文件逐字节一致；
   - 本仓 AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；
   - sync 产生的托管文件变化随部署记录一起由流程提交，不 push；
   - 若 sync 再次向 `.claude/settings.json` 追加重复的 SessionStart 条目（已知缺陷），按前几版部署记录同样还原并记录。
3. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.11 独立 smoke 模块应覆盖集合安装态 smoke（SMOKE-core-294～297）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是 **0.16.10**，处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装第 ③ 步的回滚制品（计划时为本机全局 0.16.10），复核 `--version` 为 `0.16.10`；账本记 `result=failed`，不推进。
- **成功部署后要回到 0.16.10**：执行 `openlogos deploy --env test --rollback`。账本 `previous_ref` 为 `dc25e54…`（0.16.10 的部署提交），该提交含 `scripts/deploy-local.mjs`。回到 0.16.10 后，用 0.16.10 在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- **成功落账后 smoke 失败**：按通用方案第五节「(c)」处置：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：配置字段与文件格式均不变，只改应覆盖集合的取值；回到 0.16.10 后按 0.16.10 的范围规则执行。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令；runlogos 由用户在升级全局 CLI 后自行执行 Team smoke。
- 不为本仓声明 `deployment_gates` 或 `smoke.modules`：本仓是单模块项目，按模块区分不启用。

### 追溯

- 功能规格：§2.98.6。
- 根规范：`spec/environments.md` §14.5；`spec/test-results.md`「按模块限定 smoke 范围的运行约定」中的「应覆盖用例」。
- 场景：S19「按模块限定 smoke（module-scoped-env-smoke）」中的异常「独立模块与不带前缀的规格」「只配置路径覆盖的模块」。
- 测试：UT-S19-83 起、ST-S19-32 起，修订的 UT-S19-74、UT-S19-76、ST-S19-30；安装态 smoke：SMOKE-core-294 起，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 来源提案：smoke-scope-isolated-modules（决策 C01、C02）。

## OpenLogos 0.16.12 本机测试环境发布（module-scoped-phase-reports）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

把多模块项目按模块的阶段报告（来源提案 `module-scoped-phase-reports`，决策 C01、proposal-r1 F1～F3，功能规格 §2.99）装进本机全局安装态。runlogos 的 team（initial 模块）需要它才能凭 `team-acceptance-report.md` 离开 phase.3-6，并继续走部署、冒烟与 launch。新行为只在全局 `openlogos` 升级后才对各项目生效。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，来源提案决策 C02，`source: policy`）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。提案通道已完成受控落标，部署成功后**不再**另行执行 `openlogos deploy-done`，否则会生成新的 deploy_id 和不带 ref 的账本记录，覆盖本次部署身份。
- **授权**：半自动模式逐次由用户明确授权；`next --auto` 模式以本次 deliver-entry 门的 `gate_auto_passed=true` 为执行依据。`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.12 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；公开发布另立 release 提案。不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。
- **本仓不受新行为影响**：openlogos 本仓是单模块项目，模块报告不适用（功能规格 §2.99.1），verify / 部署 / smoke 与 launch 行为与 0.16.11 一致；本次部署仍写共用报告。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：`openlogos deploy` 部署的是 HEAD。部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净；未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。若 `VERIFY_PASS` 早于代码评审的修复，须在部署记录写明修复后全量 `npm test` 的结果。
3. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.11`（smoke-scope-isolated-modules 的本机全局版本，未发布到 npm）。候选为下一 patch `0.16.12`，执行 `npm view @miniidealab/openlogos@0.16.12 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.12`，由脚本一次更新全部版本载体，并调用既有生成器重算 `cli/asset-manifest.json`，**禁止手改** manifest。脚本会把 `cli/src/lib/local-release-candidate.ts` 的回滚版本设为升版前版本，应为 `0.16.11`；不符时改为 `0.16.11`，并在部署记录说明。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.12]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Fixed**：多模块项目中 initial 模块的验收、部署、冒烟三个阶段改认按模块的报告 `<module>-acceptance-report.md` / `<module>-deployment-report.md` / `<module>-smoke-report.md`，不再在 phase.3-6 卡死，也不再被其他模块的共用报告误判完成；三个阶段只在前序阶段完成或跳过后才算完成。`openlogos launch` 对多模块 initial 模块改认同一套报告，Gate 只读 Summary 表的 Gate 行。
   - **Changed**：verify 为本次覆盖的每个 initial 模块按其用例子集写模块验收报告，无法归属到模块的运行级失败计入每个模块；smoke 在目标模块确定时写模块冒烟报告；`deploy` / `deploy-done` 只在部署成功并落账后写模块部署报告，版本通道同样写。
   - **升级提示**：多模块项目的 initial 模块需重跑一次 verify（以及部署、smoke）生成模块报告；已有共用报告不迁移。单模块项目与 launched 模块行为不变。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括本提案新增的 UT-S11-101 起、ST-S11-53 起、UT-S13-122 起、ST-S13-33 起、UT-S14-22 起、ST-S14-27 起、UT-S19-90 起、ST-S19-33 起、UT-S21-23 起、UT-S42-29 起、ST-S42-09 起，以及既有 S11（含 flow-derive 等价矩阵）、S13、S14、S19、S21、S42 全部用例。它们证明单模块项目与 launched 模块零回归。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 为 `0.16.12`；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256；回滚制品由脚本第 ③ 步从当前全局安装打包，计划时应为本机全局的 `0.16.11`；
   - 部署前账本 `test.current_ref` 为 `131bff56142155a3148be9aab9c1ba6667bb8ec6`（0.16.11，deploy `29aa0423`），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：本次改动随包规范与 Skill（`spec/flow-spec.md`、`spec/test-results.md`、`spec/environments.md`、`spec/directory-convention.md`、`skills/deployment-executor/SKILL.md`）。在主工作树执行一次 `openlogos sync` 并读回：
   - `logos/spec/` 下这四份规范、`logos/skills/deployment-executor/SKILL.md` 的托管副本与全局包内同名文件逐字节一致；
   - 本仓 AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；
   - sync 产生的托管文件变化随部署记录一起由流程提交，不 push；
   - 若 sync 再次向 `.claude/settings.json` 追加重复的 SessionStart 条目（已知缺陷），按前几版部署记录同样还原并记录。
3. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.12 多模块按模块阶段报告安装态 smoke（SMOKE-core-298～302）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是 **0.16.11**，处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装第 ③ 步的回滚制品（计划时为本机全局 0.16.11），复核 `--version` 为 `0.16.11`；账本记 `result=failed`，不推进。
- **成功部署后要回到 0.16.11**：执行 `openlogos deploy --env test --rollback`。账本 `previous_ref` 为 `131bff5…`（0.16.11 的部署提交），该提交含 `scripts/deploy-local.mjs`。回到 0.16.11 后，用 0.16.11 在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- **成功落账后 smoke 失败**：按通用方案第五节「(c)」处置：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：只新增模块报告文件，配置与既有报告格式不变；回到 0.16.11 后多余的模块报告文件被忽略，不影响 0.16.11 的判定。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令；runlogos 由用户在升级全局 CLI 后自行重跑 team 的 verify、部署与 smoke。
- 不为本仓生成模块报告：本仓是单模块项目。

### 追溯

- 功能规格：§2.99。
- 根规范：`spec/flow-spec.md` §9；`spec/test-results.md`「多模块项目的模块验收报告与模块冒烟报告（module-scoped-phase-reports）」；`spec/environments.md` §14.9；`spec/directory-convention.md`。
- 场景：S11「initial phase 派生」、S13「多模块项目写模块验收报告」、S14「多模块 initial 模块的 launch 前置」、S19「多模块项目写模块冒烟报告」、S21 与 S42「initial 模块的模块部署报告」。
- 测试：UT-S11-101 起、ST-S11-53 起、UT-S13-122 起、ST-S13-33 起、UT-S14-22 起、ST-S14-27 起、UT-S19-90 起、ST-S19-33 起、UT-S21-23 起、UT-S42-29 起、ST-S42-09 起；安装态 smoke：SMOKE-core-298 起，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 来源提案：module-scoped-phase-reports（决策 C01、C02）。

## OpenLogos 0.16.13 本机测试环境发布（release-0-16-13）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

把 CLI 退出时管道输出完整排空的修复（来源提案 `fix-cli-exit-truncates-piped-output`，归档提交 `0fafcc6`，场景 S16「非零退出时 JSON envelope 排空后退出 > CLI 入口统一设置阻塞写」EX-2.7、EX-2.8）装进本机全局安装态。RunLogos driver 以 Node `spawn` 读取 `change-lint --format json`、`merge` 等命令的输出，只有全局 `openlogos` 升级后才不再在 8192 字节处被截断。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，来源提案决策 C02，`source: policy`）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。提案通道已完成受控落标，部署成功后**不再**另行执行 `openlogos deploy-done`，否则会生成新的 deploy_id 和不带 ref 的账本记录，覆盖本次部署身份。
- **授权**：用户 2026-10-31 对本提案全链路明确授权（决策 C01，不含 `git push`）；`next --auto` 模式以本次 deliver-entry 门的 `gate_auto_passed=true` 为执行依据。`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.13 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；公开发布另立 release 提案。不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。
- **本仓行为**：本次只改 CLI 的输出写入方式，输出内容、envelope、退出码不变；本仓 verify / 部署 / smoke 的判定与 0.16.12 一致。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：`openlogos deploy` 部署的是 HEAD。部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净；未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
3. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.12`（module-scoped-phase-reports 的本机全局版本，未发布到 npm）。候选为下一 patch `0.16.13`，执行 `npm view @miniidealab/openlogos@0.16.13 version` 应返回 E404（计划时 registry 最高为 `0.16.7`）。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.13`，由脚本一次更新全部版本载体，并调用既有生成器重算 `cli/asset-manifest.json`，**禁止手改** manifest。脚本会把 `cli/src/lib/local-release-candidate.ts` 的回滚版本设为升版前版本，应为 `0.16.12`；不符时改为 `0.16.12`，并在部署记录说明。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.13]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Fixed**：CLI 写出输出后立即退出时，经管道或 socket 读取的 stdout / stderr 不再被截断（Node `spawn` 消费方在 macOS 下此前只收到 8192 字节）。CLI 入口对非 TTY 的 stdout / stderr 设阻塞写，覆盖全部命令、全部退出码；`change-lint --format json` 的大量违规、`merge` preflight 违规清单都能完整读到，退出码不变。
   - **Changed**：`deploy` 执行阶段（script 与 ci）与 `watch` 常驻期在运行期间保持异步写，消费方暂停读取时部署超时仍按时终止进程树、SIGINT / SIGTERM 仍完成清理；区间结束后先排空再恢复阻塞写，最终结论完整。
   - **升级提示**：父进程以管道启动 CLI 却从不读取输出时，CLI 会在缓冲写满后等待读取，而不是丢掉尾部后退出。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括来源提案的 UT-S16-46～UT-S16-55、ST-S16-06，既有 S16（含 EX-2.6 的 UT-S16-42～45、ST-S16-05）、S23 watch、S42 / S43 部署全部用例，以及 UT-S19-46（版本身份）、UT-S19-49（asset-manifest 自洽）。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 为 `0.16.13`；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256；回滚制品由脚本第 ③ 步从当前全局安装打包，计划时应为本机全局的 `0.16.12`；
   - 部署前账本 `test.current_ref` 为 `06485bef9633ab4df1932aa6ec6af94b2ffca30a`（0.16.12，deploy `489a82fc`），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：本次不改随包规范与 Skill。在主工作树执行一次 `openlogos sync` 并读回：
   - 本仓 AGENTS.md / CLAUDE.md 与 sync 前逐字节一致；
   - sync 只预期刷新版本戳；产生的托管文件变化随部署记录一起由流程提交，不 push；
   - 若 sync 再次向 `.claude/settings.json` 追加重复的 SessionStart 条目（已知缺陷），按前几版部署记录同样还原并记录。
3. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.13 CLI 管道输出完整排空安装态 smoke（SMOKE-core-303～305）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是 **0.16.12**，处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装第 ③ 步的回滚制品（计划时为本机全局 0.16.12），复核 `--version` 为 `0.16.12`；账本记 `result=failed`，不推进。
- **成功部署后要回到 0.16.12**：执行 `openlogos deploy --env test --rollback`。账本 `previous_ref` 为 `06485be…`（0.16.12 的部署提交），该提交含 `scripts/deploy-local.mjs`。回到 0.16.12 后，用 0.16.12 在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- **成功落账后 smoke 失败**：按通用方案第五节「(c)」处置：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：配置字段、文件格式与输出内容均不变；回到 0.16.12 后恢复原有的异步写行为。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。
- 不改任何 CLI 行为代码：修复已在来源提案验收并归档。

### 追溯

- 场景：S16「非零退出时 JSON envelope 排空后退出 > CLI 入口统一设置阻塞写」EX-2.7、EX-2.8。
- 需求：`core-01-requirements.md`「S16: CLI 退出时管道输出完整排空要求」。
- 测试：UT-S16-46～UT-S16-55、ST-S16-06；安装态 smoke：SMOKE-core-303～SMOKE-core-305，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 来源提案：fix-cli-exit-truncates-piped-output；本提案：release-0-16-13（决策 C01、C02）。

## 官网提示词速查页发布检查（docs-prompt-cheatsheet）

本提案 `docs-prompt-cheatsheet` 在官网「快速开始」分组新增中英文「提示词速查」页（slug `getting-started/prompt-cheatsheet`），并在入门简介页加入口。改动只在 `website/` 源码与新增的 smoke runner，不改 CLI 运行时行为，不发 npm 包。沿用「OpenLogos 0.16.0 官网文档补齐发布检查」与 §十五「仅部署官网文档」的口径，只走 `website_release_sync` 的构建与部署链路，不走 §一的 tag 驱动发布。

### 部署目标与授权边界

- **目标环境（生产，登记表 `prod`）**：Cloudflare Pages 项目 `openlogos`，生产域名 `https://openlogos.ai`。`prod` 未配置 `deploy`、`require_approval`、`promote_from`，部署不会停在审批或晋级；`openlogos deploy` 对该环境不可用（`DEPLOY_NOT_CONFIGURED`），部署由本机命令完成后用 `openlogos deploy-done` 记录。
- **部署方式**（来源提案决策 C01）：verify 通过后在本机执行官网构建与部署，使用用户本机的 Cloudflare 凭据。
- **不做**（来源提案决策 C02）：不升版本号，不改 `CHANGELOG.md`，不打 tag，不执行 `npm publish` / `npm dist-tag`，不创建或编辑 GitHub Release。
- **人类确认点**：
  - 部署执行需要用户明确授权；
  - `git push` 是独立的人类确认点，在 archive 之后再询问，部署授权不连带覆盖它。当前分支含未推送的 0.16.8～0.16.13 提交，推送什么由用户届时单独决定；
  - 全自动 `--auto` 模式下按 standing 授权执行。

### 发布前检查

依次全部通过才可部署：

1. **页面齐备**：
   - `website/src/content/docs/getting-started/prompt-cheatsheet.mdx` 与 `website/src/content/docs/zh/getting-started/prompt-cheatsheet.mdx` 都已落盘，slug 一致；
   - `website/astro.config.mjs` 的「快速开始」分组在「首次 AI 协作」之后登记该页（中文标签「提示词速查」）；
   - 中英文 `getting-started/index.md` 都含指向该页的入口。
2. **官网源码差异只含本提案**：`git diff --stat v0.16.7..HEAD -- website` 的文件清单只能是第 1 项列出的文件、`website/scripts/smoke-releases.mjs`（smoke 规格「复用用例的记账交接」要求的窗口改动）、`website/public/fonts/NotoSansSC-*.subset.woff2`（新页面引入新汉字后由 `npm run build` 的字体子集化步骤重新生成的构建产物，不含文档内容），以及 `website/src/data/releases.json`（0.16.7 发布同步时提交的生成数据）。出现其他文件说明有未公开版本的文档改动混入，停止部署并报告。
3. **版本基线核对**（页面按已公开的 0.16.7 编写）：
   - 页面中出现的每个 `openlogos <命令>` 顶层命令，都在 `npx -y @miniidealab/openlogos@0.16.7 --help` 的 Commands 段中（`slice` 按已知 help 漏列例外处理，以 0.16.7 源码 `cli/src/index.ts` 的分派为准）；
   - 宿主差异区块的每条事实（命令触发方式、门禁对 shell 命令与文件写入的处理）都能在 `git show v0.16.7:spec/<宿主>-plugin.md` 或 `git show v0.16.7:spec/pretooluse-guard.md` 中找到依据；无依据的条目删除，不得凭记忆补写。
4. **不含客户信息**：页面不出现来源客户的名称、客户内部系统名称或客户对话原文。
5. **构建与测试**：`cd website && npm ci && npm run build` 通过（含 releases 数据生成、字体抓取与子集化），`cd website && npm test` 全绿。
6. **发布动态不回退**：构建后 `website/src/data/releases.json` 的 `latestVersion` 等于 `npm view @miniidealab/openlogos dist-tags.latest`（计划时为 `0.16.7`）。生成脚本失败时会回退到已提交缓存，因此必须核对这个值。
7. **smoke runner 自测**：`scripts/smoke-website-prompt-cheatsheet.js` 以自测模式指向本地预览（`cd website && npm run preview`），对 SMOKE-core-306～307 与复用的 SMOKE-core-21 / 23 全部 pass。自测在部署前进行，不要求生产部署记录（evidence 注明 `deploy_record=not-required(self-test)`），不得借用旧部署记录。自测结果写独立账本，不进项目正式 smoke 账本。站内绝对 URL 按 smoke 规格「官网提示词速查页发布后 smoke」的 URL 重定位规则改写到预览 origin，evidence 的实际请求 URL 清单中没有任何一条去往其他 origin。
8. **记录回滚目标**：执行只读命令 `npx wrangler pages deployment list --project-name openlogos`，记下当前生产部署的 ID 与来源提交，作为回滚目标。

### 部署执行

- 前提：工作树干净，待部署提交已包含本提案全部 `website/` 改动与 smoke runner；发布前检查全部通过。
- 命令：
  ```bash
  cd website && npm run build && npx wrangler pages deploy dist --project-name openlogos --branch master
  ```
  显式写出 `--branch master`，让部署落到生产，不随当前 git 分支（本提案在 `feat/ontology-layer` 上进行）落到预览环境。
- 记录 wrangler 输出的部署 URL、部署 ID，以及部署对应的 git 提交号。

### 部署后检查

按以下顺序执行。正式 smoke 依赖本次部署记录，因此先写记录、再跑 smoke：

1. **先写本次部署事实**：部署成功、拿到 URL、ID 与提交号后，立即写入 `logos/resources/verify/deployment-report.md`，内容包括：
   - `website_docs_deploy_change: docs-prompt-cheatsheet`、`website_docs_deploy_url: <wrangler 输出的部署 URL>`、`website_docs_deploy_id: <部署 ID>` 三行（smoke 正式模式读取这三行，change 行不等于本提案即视为旧记录）；
   - 部署提交号与回滚目标部署 ID；
   - 发布前检查第 2、3、5、6、7 项的结果摘要。
2. **记录部署完成**：执行 `openlogos deploy-done --env prod --ref <部署提交号>`（Gate 3.7）。
3. **正式 smoke**：执行 `openlogos smoke`，经 `scripts/run-smoke.js` 完整发现链路运行。runner 正式模式对 `https://openlogos.ai` 执行，SMOKE-core-306～307 与复用的 SMOKE-core-21 / 23 全部 pass；正式账本中这四个 ID 各恰有一条来自生产的记录（交接规则见 smoke 规格「复用用例的记账交接」）。
4. **补入结果**：把 smoke 结果摘要追加到第 1 步的部署记录。

### 失败处置与回滚

- **部署前任一检查失败**：不部署，修复后重走全部发布前检查。不产生公网痕迹。
- **wrangler 部署失败**（凭据、网络、配额）：生产仍是原部署，不需要回滚。修复环境后重新执行部署命令。
- **部署成功但 smoke 失败，或发现内容错误**：
  1. 在 Cloudflare Pages 控制台把生产回滚到「发布前检查第 8 项」记录的部署；
  2. 修复 `website/` 源码后重走发布前检查并重新部署；
  3. 不涉及 npm、tag 或 GitHub Release。
- **回滚范围**：只影响官网静态内容。`releases.json` 数据随回滚的那次部署一起恢复，不手改。

### 数据与兼容

- 无数据库，无数据迁移。
- 文档 URL 只增不删，既有页面 slug 全部保留，外部链接不失效。
- CLI 包与 npm registry 不变；`/releases` 的 latest 仍为 npm `dist-tags.latest`。

### 追溯

- 来源提案：docs-prompt-cheatsheet（决策 C01 部署方式、C02 不发版且 push 单独确认）。
- 沿用：「OpenLogos 0.16.0 官网文档补齐发布检查」，本文件 §十一「官网发布动态构建策略」、§十五「仅部署官网文档」口径。
- smoke：`core-smoke-test-cases.md`「官网提示词速查页发布后 smoke（SMOKE-core-306～307）」。

## 官网友情链接发布检查（add-markdown6-friend-link）

本提案 `add-markdown6-friend-link` 在官网营销页共用布局 `website/src/layouts/BaseLayout.astro` 的 footer 增加一行指向 Markdown6（`https://markdown6.com/`）的友情链接，中英文同时生效。改动只在该布局与新增的 smoke runner，不改 CLI 运行时行为，不发 npm 包。沿用「官网提示词速查页发布检查（docs-prompt-cheatsheet）」与 §十五「仅部署官网文档」的口径，只走 `website_release_sync` 的构建与部署链路。

### 部署目标与授权边界

- **目标环境（生产，登记表 `prod`）**：Cloudflare Pages 项目 `openlogos`，生产域名 `https://openlogos.ai`。`prod` 未配置 `deploy`、`require_approval`、`promote_from`；`openlogos deploy` 对该环境不可用，部署由本机命令完成后用 `openlogos deploy-done` 记录。
- **部署方式**（来源提案决策 C01）：verify 通过后在本机构建并部署，使用用户本机的 Cloudflare 凭据。
- **不做**（来源提案决策 C02）：不升版本号，不改 `CHANGELOG.md`，不打 tag，不执行 `npm publish` / `npm dist-tag`，不创建或编辑 GitHub Release。
- **人类确认点**：部署执行需要用户明确授权；`git push` 是独立的人类确认点，在 archive 之后再询问，部署授权不连带覆盖它；全自动 `--auto` 模式下按 standing 授权执行。

### 发布前检查

依次全部通过才可部署：

1. **改动齐备**：`website/src/layouts/BaseLayout.astro` 的 footer 含友情链接一行（中文「友情链接」、英文「Friends」，`href="https://markdown6.com/"`、`target="_blank"`、`rel="noopener noreferrer"`、`aria-label`）；`scripts/smoke-website-friend-link.js` 已落盘。
2. **官网源码差异只含本提案**：以当前生产部署的来源提交为基准（计划时为 `4aa2f74`，即部署 `73db153c`），`git diff --stat <基准>..HEAD -- website` 的文件清单只能是 `website/src/layouts/BaseLayout.astro` 与 `website/public/fonts/NotoSansSC-*.subset.woff2`（新增文字后由 `npm run build` 字体子集化步骤重新生成的构建产物，不含文档内容）。出现其他文件说明有其他未部署的官网改动混入，停止部署并报告。
3. **构建与测试**：`cd website && npm ci && npm run build` 通过（字体子集化需要 python3 的 fonttools 与 brotli），`cd website && npm test` 全绿；构建后工作树仍干净。
4. **发布动态不回退**：构建后 `website/src/data/releases.json` 的 `latestVersion` 等于 `npm view @miniidealab/openlogos dist-tags.latest`。
5. **smoke runner 自测**：`scripts/smoke-website-friend-link.js` 以自测模式指向本地预览（`cd website && npm run preview`），SMOKE-core-308 pass。自测在部署前进行，不要求生产部署记录（evidence 注明 `deploy_record=not-required(self-test)`），不得借用旧部署记录；自测结果写独立账本，不进项目正式 smoke 账本。
6. **记录回滚目标**：执行只读命令 `npx wrangler pages deployment list --project-name openlogos`，记下当前生产部署的 ID 与来源提交，作为回滚目标。

### 部署执行

- 前提：工作树干净，待部署提交已包含本提案全部 `website/` 改动与 smoke runner；发布前检查全部通过。
- 命令：
  ```bash
  cd website && npm run build && npx wrangler pages deploy dist --project-name openlogos --branch master
  ```
  显式写出 `--branch master`，让部署落到生产，不随当前 git 分支落到预览环境。
- 记录 wrangler 输出的部署 URL、部署 ID，以及部署对应的 git 提交号。

### 部署后检查

按以下顺序执行。正式 smoke 依赖本次部署记录，因此先写记录、再跑 smoke：

1. **先写本次部署事实**：在 `logos/resources/verify/deployment-report.md` 追加一份以一级标题开头的本次报告，含 `website_docs_deploy_change: add-markdown6-friend-link`、`website_docs_deploy_url: <部署 URL>`、`website_docs_deploy_id: <部署 ID>` 三行（smoke 正式模式只在 change 行所属的那份报告内读取 url / id），以及部署提交号、回滚目标部署 ID、发布前检查第 2～5 项的结果摘要。
2. **记录部署完成**：执行 `openlogos deploy-done --env prod --ref <部署提交号>`（Gate 3.7）。
3. **正式 smoke**：执行 `openlogos smoke`，runner 正式模式对 `https://openlogos.ai` 执行 SMOKE-core-308 并 pass。
4. **补入结果**：把 smoke 结果摘要追加到第 1 步的部署记录。

### 失败处置与回滚

- **部署前任一检查失败**：不部署，修复后重走全部发布前检查。不产生公网痕迹。
- **wrangler 部署失败**（凭据、网络、配额）：生产仍是原部署，不需要回滚。修复环境后重新执行部署命令。
- **部署成功但 smoke 失败，或发现内容错误**：在 Cloudflare Pages 控制台把生产回滚到「发布前检查第 6 项」记录的部署；修复 `website/` 源码后重走发布前检查并重新部署；不涉及 npm、tag 或 GitHub Release。
- **回滚范围**：只影响官网静态内容，无数据迁移。

### 数据与兼容

- 无数据库，无数据迁移。
- 不删改任何现有 URL 与导航链接；外链使用 `rel="noopener noreferrer"`。
- CLI 包与 npm registry 不变；`/releases` 的 latest 仍为 npm `dist-tags.latest`。

### 追溯

- 来源提案：add-markdown6-friend-link（决策 C01 部署方式、C02 不发版且 push 单独确认、C03 只放营销页 footer）。
- 沿用：「官网提示词速查页发布检查（docs-prompt-cheatsheet）」，本文件 §十五「仅部署官网文档」口径。
- 页面设计：`core-02-docs-website-experience.md`「二、信息结构」页脚条目。
- smoke：`core-smoke-test-cases.md`「官网友情链接发布后 smoke（SMOKE-core-308）」。

## OpenLogos 0.16.14 本机测试环境发布（release-0-16-14）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

给已经装在本机全局的「提案分支同步主分支」能力一个可分辨的版本号。该能力来自提案 `branch-sync-generated-files`（归档提交 `89ec967`，场景 S44），新增 `openlogos branch sync` 与 `openlogos branch status`；它没有升版，2026-11-12 已以版本通道装到本机全局（deploy `b4c84de2`），版本号仍是 0.16.13。于是本机先后有两份内容不同的安装态都叫 0.16.13（提交 `6aed03a` 与 `89ec967`），`openlogos --version` 分不出有没有 `branch` 命令。本次把版本号升到 0.16.14 后重新部署，不改任何 CLI 行为代码。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，来源提案决策 C02，`source: policy`）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。提案通道已完成受控落标，部署成功后**不再**另行执行 `openlogos deploy-done`，否则会生成新的 deploy_id 和不带 ref 的账本记录，覆盖本次部署身份。
- **授权**：升版与部署由用户 2026-11-12 明确要求（决策 C01）。`openlogos merge`、`verify`、部署执行、`smoke`、`archive` 仍各自是人类确认点；`next --auto` 模式下以对应门的 `gate_auto_passed=true` 为执行依据。`test` 未配置 `promote_from` / `require_approval`。本方案不含 `git push`。
- **版本号边界**：0.16.14 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；公开发布另立 release 提案。不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。
- **本仓行为**：0.16.14 相对当前全局安装态（提交 `89ec967`）只有版本号、CHANGELOG 与安装态 smoke runner 的差异；本仓 verify / 部署 / smoke 的判定不变。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：`openlogos deploy` 部署的是 HEAD。部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净；未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
3. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.13`（未发布到 npm）。候选为下一 patch `0.16.14`，执行 `npm view @miniidealab/openlogos@0.16.14 version` 应返回 E404（计划时 registry 最高为 `0.16.7`）。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.14`，由脚本一次更新全部版本载体，并调用既有生成器重算 `cli/asset-manifest.json`，**禁止手改** manifest。脚本会把 `cli/src/lib/local-release-candidate.ts` 的回滚版本设为升版前版本，应为 `0.16.13`；不符时改为 `0.16.13`，并在部署记录说明。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.14]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：`openlogos branch sync`——把主分支同步进当前分支。验收报告与测试结果账本（及 `branch_sync.replace_paths` 追加的同类文件）取主分支版本；`logos-project.yaml` 对照两条分支的共同起点逐条合并（单侧的新增、修改、删除都保留，并发改动报冲突，计数器取较大者）；没有剩余冲突时完成合并提交，仍有冲突时保留合并现场并列出剩余冲突（退出码 2）；引入主分支提交后清除验收与交付标记。
   - **Added**：`openlogos branch status`——只读输出当前分支、主分支及其来源、共同起点、落后与领先的提交数。两个命令都支持 `--base <ref>` 与 `--format json`。
   - **Added**：`logos.config.json` 可选配置 `branch_sync`（`base_branch`、`replace_paths`）；根规范 `spec/branch-sync.md`。
   - **升级提示**：`branch sync` 不推送、不拉取，主分支引用是否最新由调用方负责；基线运行目录、基线事件账本与部署报告不会被替换或删除；主分支新增的路径在工作区已被未跟踪或被忽略的文件占用时，同步在发起合并前拒绝。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括来源提案的 UT-S44-01～UT-S44-28、ST-S44-01～ST-S44-05，既有 S13（verify 与沙箱写入白名单）、S18（资源索引补录）、S33（基线事务锁与恢复门）、S42 / S43 部署全部用例，以及 UT-S19-46（版本身份）、UT-S19-49（asset-manifest 自洽）。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 为 `0.16.14`；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256；回滚制品由脚本第 ③ 步从当前全局安装打包，计划时应为提交 `89ec967` 的 0.16.13 安装态；
   - 部署前账本 `test.current_ref` 为 `89ec9671db4ccd4c7b8036e4482060d5f651c672`（0.16.13，deploy `b4c84de2`），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：来源提案新增了根规范 `spec/branch-sync.md`，并修改了 `spec/cli-json-output.md` 与 `spec/logos.config.schema.json`，本仓 `logos/spec/` 下的托管副本尚未刷新。在主工作树执行一次 `openlogos sync` 并读回：
   - `logos/spec/branch-sync.md` 存在，且与全局安装包内的 `spec/branch-sync.md` 逐字节一致；`logos/spec/cli-json-output.md`、`logos/spec/logos.config.schema.json` 与包内对应文件逐字节一致；
   - 本仓 AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳，不出现与本次发布无关的改写；
   - sync 产生的托管文件变化随部署记录一起由流程提交，不 push；
   - 若 sync 再次向 `.claude/settings.json` 追加重复的 SessionStart 条目（已知缺陷），按前几版部署记录同样还原并记录。
3. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.14 提案分支同步安装态 smoke（SMOKE-core-309～311）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是**提交 `89ec967` 的 0.16.13 安装态**（含 `branch` 命令、版本号为 0.16.13），处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装第 ③ 步的回滚制品，复核 `--version` 为 `0.16.13` 且 `openlogos branch status` 可用；账本记 `result=failed`，不推进。
- **成功部署后要回退**：执行 `openlogos deploy --env test --rollback`。账本 `previous_ref` 为 `89ec967…`，该提交含 `scripts/deploy-local.mjs`。回退后用回退到的版本在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。
- **要回到没有 `branch` 命令的 0.16.13**：以版本通道执行 `openlogos deploy --env test --ref 6aed03a`。
- **成功落账后 smoke 失败**：按通用方案第五节「(c)」处置：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：配置字段、文件格式与既有命令的输出均不变。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。
- 不改任何 CLI 行为代码：`branch` 命令已在来源提案验收并归档。

### 追溯

- 场景：S44「提案分支同步主分支：生成文件与登记表」。
- 需求：`core-01-requirements.md`「S44: 提案分支同步主分支：生成文件与登记表」。
- 测试：UT-S44-01～UT-S44-28、ST-S44-01～ST-S44-05；安装态 smoke：SMOKE-core-309～SMOKE-core-311，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 来源提案：branch-sync-generated-files；本提案：release-0-16-14（决策 C01、C02）。

## OpenLogos 0.16.15 本机测试环境发布（release-0-16-15）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

把两项已经验收并归档、但尚未进入本机全局安装态的修复装上。两个来源提案立案时都声明「无需部署、随常规版本发布」，所以归档后全局安装态仍是 0.16.14（deploy `fb83df50`，提交 `ac3ddea`）：

- `fix-guard-background-record-never-closed`（归档提交 `b8b8f8c`，场景 S09-F）：guard 的后台执行记录在 Stop 时按宿主给出的后台任务现状关闭；建立超过 7 天且不属于当前会话的记录在任一检查点超期关闭；SessionStart 入口把宿主输入转交事后检查引擎。
- `fix-merge-hang-on-baseline-blob-stdin`（归档提交 `50672c0`，场景 S09）：`openlogos merge` 写合并基线时不再经标准输入向 git 传内容，消除偶发卡死到调用方超时的问题。

本次把版本号升到 0.16.15 后重新部署，不改任何 CLI 与 guard 行为代码。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，来源提案决策 C02，`source: policy`）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。提案通道已完成受控落标，部署成功后**不再**另行执行 `openlogos deploy-done`，否则会生成新的 deploy_id 和不带 ref 的账本记录，覆盖本次部署身份。
- **授权**：升版与部署由用户 2026-11-13 明确要求（决策 C01）。`openlogos merge`、`verify`、部署执行、`smoke`、`archive` 仍各自是人类确认点；`next --auto` 模式下以对应门的 `gate_auto_passed=true` 为执行依据。`test` 未配置 `promote_from` / `require_approval`。本方案不含 `git push`。
- **版本号边界**：0.16.15 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；公开发布另立 release 提案。不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。
- **本仓行为**：0.16.15 相对当前全局安装态（提交 `ac3ddea`）多出上述两项修复，以及版本号、CHANGELOG 与安装态 smoke runner 的差异；本仓 verify / 部署 / smoke 的判定不变。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：`openlogos deploy` 部署的是 HEAD。部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净；未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
3. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.14`（未发布到 npm）。候选为下一 patch `0.16.15`，执行 `npm view @miniidealab/openlogos@0.16.15 version` 应返回 E404（计划时 registry 最高为 `0.16.7`）。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.15`，由脚本一次更新全部版本载体，并调用既有生成器重算 `cli/asset-manifest.json`，**禁止手改** manifest。脚本会把 `cli/src/lib/local-release-candidate.ts` 的回滚版本设为升版前版本，应为 `0.16.14`；不符时改为 `0.16.14`，并在部署记录说明。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.15]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Fixed**：guard 的后台执行记录不再只增不减。后台任务自行结束后，本会话下一次 Stop 按宿主给出的进行中任务清单关闭对应记录（只看任务标识是否仍在清单中）；建立超过 7 天且不属于当前会话的记录在任一检查点关闭；SessionStart 入口把宿主输入转交引擎，使新会话开始时就能回收历史记录。
   - **Fixed**：`openlogos merge` 偶发卡死到调用方超时。合并基线改为先写入系统临时目录下的独占文件，再以 `git hash-object -w --no-filters` 入库，不再经标准输入传内容；同样的字节得到同样的 blob 标识，已合并提案的基线不受影响。
   - **升级提示**：guard 修复位于各项目 `.claude/openlogos/bin/` 下的托管副本，升级 CLI 后需在各项目执行一次 `openlogos sync` 才生效。已堆积的后台执行记录不会立刻全部消失：属于当前会话且已取得任务标识的，在下一次 Stop 关闭；其他会话留下的，在建立满 7 天后的检查点关闭；超期关闭后，仍在运行的脱离会话进程之后的写入不再归到任何记录。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括两个来源提案的 UT-S09-481～UT-S09-488、ST-S09-210～ST-S09-217，既有 S09 guard 执行记录生命周期（UT-S09-395～UT-S09-401、ST-S09-158～ST-S09-168）与增量修正（UT-S09-429～UT-S09-447、ST-S09-196～ST-S09-201）全部用例，S42 / S43 部署全部用例，以及 UT-S19-46（版本身份）、UT-S19-49（asset-manifest 自洽）。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 为 `0.16.15`；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256；回滚制品由脚本第 ③ 步从当前全局安装打包，计划时应为提交 `ac3ddea` 的 0.16.14 安装态；
   - 部署前账本 `test.current_ref` 为 `ac3ddea4a80f554b15bf28d810985bc5f624adc6`（0.16.14，deploy `fb83df50`），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：guard 修复改动了分发源 `plugin/bin/guard-post-check.cjs` 与 `plugin/bin/openlogos-phase`，并修改了根规范 `spec/pretooluse-guard.md`；本仓 `.claude/openlogos/bin/` 与 `logos/spec/` 下的托管副本尚未刷新。在主工作树执行一次 `openlogos sync` 并读回：
   - `.claude/openlogos/bin/guard-post-check.cjs`、`.claude/openlogos/bin/openlogos-phase` 与全局安装包内 `claude-plugin-template/bin/` 下的同名文件逐字节一致；
   - `logos/spec/pretooluse-guard.md` 与包内 `spec/pretooluse-guard.md` 逐字节一致；
   - 本仓 AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳，不出现与本次发布无关的改写；
   - sync 产生的托管文件变化随部署记录一起由流程提交，不 push；
   - 若 sync 再次向 `.claude/settings.json` 追加重复的 SessionStart 条目（已知缺陷），按前几版部署记录同样还原并记录。
3. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.15 guard 后台记录收敛与 merge 基线写入安装态 smoke（SMOKE-core-312～314）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。
4. **本仓存量记录的预期**：sync 之后，本仓 `logos/.openlogos-runtime/guard-records/` 下已堆积的后台执行记录不会立刻清空。属于当前会话且已取得任务标识的，在该会话下一次 Stop 关闭；其他会话留下的（计划时这批建于 2026-11-12），在建立满 7 天后的检查点关闭。部署记录如实写明 sync 前后的未关闭记录数，不手工删除记录。

### 失败处置与回滚

回滚目标是**提交 `ac3ddea` 的 0.16.14 安装态**（不含两项修复），处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装第 ③ 步的回滚制品，复核 `--version` 为 `0.16.14`；账本记 `result=failed`，不推进。
- **成功部署后要回退**：执行 `openlogos deploy --env test --rollback`。账本 `previous_ref` 为 `ac3ddea…`，该提交含 `scripts/deploy-local.mjs`。回退后用回退到的版本在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件；回退不恢复已被新引擎关闭的执行记录（它们对应的任务已结束或已超期）。
- **成功落账后 smoke 失败**：按通用方案第五节「(c)」处置：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：配置字段、文件格式、执行记录格式与既有命令的输出均不变。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令；其他项目的 guard 引擎由用户在各项目执行 `openlogos sync` 刷新。
- 不改任何 CLI 与 guard 行为代码：两项修复已在来源提案验收并归档。
- 不手工清理本仓的后台执行记录。

### 追溯

- 场景：S09「S09-F launched 无提案时 guard 按版本控制内容判定时序」Step 29、Step 63～65；S09「S09 已合并提案的增量修正时序」EX-9.46。
- 需求：`core-01-requirements.md`「guard 以版本控制内容为保护对象需求」AC-GUARD-VCS-08、AC-GUARD-VCS-29。
- 测试：UT-S09-481～UT-S09-488、ST-S09-210～ST-S09-217；安装态 smoke：SMOKE-core-312～SMOKE-core-314，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 来源提案：fix-guard-background-record-never-closed、fix-merge-hang-on-baseline-blob-stdin；本提案：release-0-16-15（决策 C01、C02）。

## OpenLogos 0.16.16 本机测试环境发布（release-0-16-16）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

把已经验收并归档、但尚未进入本机全局安装态的提案 `slice-verify-efficient-mode`（归档提交 `48a623f`，场景 S13「S13 切片 checkpoint 的 owned 验收范围」、S32「S32 切片规划冻结验收范围时序」，功能规格 §2.101）装上。该提案立案时声明「无需部署、随常规版本发布」，所以归档后全局安装态仍是 0.16.15（deploy `832a26af`，提交 `8ae5a45`）。它的行为差异是：

- 新配置 `verify.slice_scope`（`auto` / `baseline` / `owned`，缺省 `auto`）与 `verify.slice_scope_threshold`（缺省 1000）；`openlogos slice plan` 落盘时把验收范围冻结进 manifest 的 `verify_scope`，同一划分重跑沿用、manifest 缺失由 checkpoint 账本恢复、真正重划才重判，并输出 `verify_scope` / `verify_scope_source`。
- `owned` 范围下 slice-checkpoint 的 eligible 只含已确认切片与本片的 owned 用例，基线回归由 final 承担；checkpoint 预跑前注入 `OPENLOGOS_VERIFY_SLICE_SCOPE`，验收报告标明验收范围，不写模块验收报告；`status` / `next` 的 `slice_verification_state` 带出 `verify_scope`。
- 根规范 `spec/test-slice-manifest.md`、`spec/test-results.md`、`spec/cli-json-output.md` 与 Skill `code-implementor`（中英文）、`slice-planner` 的口径同步改为按范围说明。

本次把版本号升到 0.16.16 后重新部署，不改任何 CLI 行为代码。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，来源提案决策 C02，`source: policy`）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。提案通道已完成受控落标，部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：用户 2026-11-17 要求部署本机全局，并授权本发布链一次跑完、不 push（决策 C01）。`test` 未配置 `promote_from` / `require_approval`。本方案不含 `git push`。
- **版本号边界**：0.16.16 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`。不改写其他仓库（包括 runlogos），不在其项目根运行任何命令。
- **本仓行为**：本仓已定义的非 manual UT/ST 用例数（计划时 2613 个）超过缺省阈值 1000，升级后本仓**新规划**的多切片提案默认冻结为 `owned`；在途提案的 manifest 不含 `verify_scope`，按 `baseline` 处理、行为不变。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净；未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
3. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.15`（未发布到 npm）。候选为下一 patch `0.16.16`，执行 `npm view @miniidealab/openlogos@0.16.16 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.16`，由脚本一次更新全部版本载体，并调用既有生成器重算 `cli/asset-manifest.json`，**禁止手改** manifest。脚本会把 `cli/src/lib/local-release-candidate.ts` 的回滚版本设为升版前版本，应为 `0.16.15`；不符时改为 `0.16.15`，并在部署记录说明。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.16]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：多切片提案的切片验收高效模式。用例数达到 `verify.slice_scope_threshold`（缺省 1000）的项目，`openlogos slice plan` 把验收范围冻结为 `owned`，此后每个 checkpoint 只验收本片与已通过前序切片的 owned 用例，基线回归集中到所有切片完成后的 final 一次完成；`verify.slice_scope` 可设为 `baseline` 保持原行为或 `owned` 强制启用。同一划分的重跑与自动恢复沿用冻结范围，manifest 缺失时从 checkpoint 账本恢复，真正重划才按当前配置重判。
   - **Added**：checkpoint 预跑前注入 `OPENLOGOS_VERIFY_SLICE_SCOPE`，验收报告标明验收范围；`status` / `next` 的 `slice_verification_state` 与 `slice plan` 输出带出 `verify_scope`（及 `verify_scope_source`）；新错误码 `SLICE_PLAN_VERIFY_SCOPE_AMBIGUOUS`、`SLICE_PLAN_VERIFY_SCOPE_CONFIG_INVALID`。
   - **升级提示**：升级后新规划的多切片提案才会冻结范围；在途提案的 manifest 不含 `verify_scope`，按 `baseline` 处理、身份与已确认切片不变。Skill 与规范副本的新口径需在各项目执行 `openlogos sync` 才生效。`spec/logos.config.schema.json` 尚未补录两个新配置项，其 `verify` 节点不限制额外属性，配置不会被拒绝。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括来源提案的 UT-S13-132～UT-S13-140、ST-S13-35～ST-S13-37、UT-S32-103～UT-S32-117、ST-S32-44～ST-S32-45，既有切片验收与恢复（`slice-aware-verify`、S32 写入口 / 恢复 / 身份绑定）全部用例，S42 / S43 部署全部用例，以及 UT-S19-46（版本身份）、UT-S19-49（asset-manifest 自洽）。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 为 `0.16.16`；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256；回滚制品由脚本第 ③ 步从当前全局安装打包，计划时应为提交 `8ae5a45` 的 0.16.15 安装态；
   - 部署前账本 `test.current_ref` 为 `8ae5a456851e9dfd0add0ae8f3de9f710db7343a`（0.16.15，deploy `832a26af`），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：来源提案修改了根规范 `spec/test-slice-manifest.md`、`spec/test-results.md`、`spec/cli-json-output.md` 与 Skill `skills/code-implementor/SKILL.md`、`skills/code-implementor/SKILL.en.md`、`skills/slice-planner/SKILL.md`；本仓 `logos/spec/` 与 `logos/skills/` 下的托管副本尚未刷新（计划时逐字节不同）。在主工作树执行一次 `openlogos sync` 并读回：
   - 上述 3 份规范与 3 份 Skill 的 `logos/` 副本与全局安装包内 `spec/`、`skills/` 下的同名文件逐字节一致；
   - 本仓 AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳，不出现与本次发布无关的改写；
   - sync 产生的托管文件变化随部署记录一起由流程提交，不 push；
   - 若 sync 再次向 `.claude/settings.json` 追加重复的 SessionStart 条目（已知缺陷），按前几版部署记录同样还原并记录。
3. **补部署报告**：自动部署记录不含版本号，而安装态 runner 的适用性检查要求 `logos/resources/verify/deployment-report.md` 记载候选版本。部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后才执行 smoke。
4. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.16 切片验收范围冻结与 owned checkpoint 安装态 smoke（SMOKE-core-315～317）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是**提交 `8ae5a45` 的 0.16.15 安装态**（不含验收范围冻结与 owned checkpoint），处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装第 ③ 步的回滚制品，复核 `--version` 为 `0.16.15`；账本记 `result=failed`，不推进。
- **成功部署后要回退**：执行 `openlogos deploy --env test --rollback`。账本 `previous_ref` 为 `8ae5a45…`，该提交含 `scripts/deploy-local.mjs`。回退后用回退到的版本在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。已用 0.16.16 写出含 `verify_scope` 的 manifest，在 0.16.15 下按未知字段保留读取、按 `baseline` 计算集合；但 `owned` manifest 的身份在 0.16.15 下不同，其已确认 checkpoint 不再被采信，需重跑对应切片。
- **成功落账后 smoke 失败**：按通用方案第五节「(c)」处置：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：既有配置、文件格式与命令输出只增不改。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos），不在其项目根运行任何命令；其他项目的 Skill 与规范副本由用户在各项目执行 `openlogos sync` 刷新。
- 不改任何 CLI 行为代码：来源提案已验收并归档。
- 不补录 `spec/logos.config.schema.json` 的两个新配置项（来源提案已决定另案处理）。

### 追溯

- 场景：S13「S13 切片 checkpoint 的 owned 验收范围」Step 1～13；S32「S32 切片规划冻结验收范围时序」Step 1～8、EX-32.26～EX-32.32。
- 需求：`core-01-requirements.md`「S13/S16/S27/S28/S31/S32 多切片验收边界与自动恢复要求」高效模式验收条件。
- 测试：UT-S13-132～UT-S13-140、ST-S13-35～ST-S13-37、UT-S32-103～UT-S32-117、ST-S32-44～ST-S32-45；安装态 smoke：SMOKE-core-315～SMOKE-core-317，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 来源提案：slice-verify-efficient-mode；本提案：release-0-16-16（决策 C01、C02）。

## OpenLogos 0.16.17 本机测试环境发布（enterprise-knowledge-base）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

把本提案实现的企业知识能力（场景 S45，功能规格 §2.102）装进本机全局安装态。行为差异：

- 新增 delta 类别 `knowledge`（`deltas/knowledge/ → logos/resources/knowledge/`），知识条目经现行 `openlogos merge` 与场景同批原子落盘；`openlogos init` 新建 `logos/resources/knowledge/` 与 `logos/resources/reference/knowledge/`；资源索引扫描纳入 `knowledge/`。
- change-lint 新增 violation `knowledge_reference_unknown`、`knowledge_id_duplicate`、`knowledge_removal_forbidden`、`knowledge_retired_id_mutated`、`knowledge_entry_invalid` 与 warning `knowledge_reference_deprecated`；没有知识条目的项目输出不变。
- 根规范 `spec/directory-convention.md`、`spec/change-management.md`、`spec/cli-json-output.md` 与 Skill prd-writer、product-designer、scenario-architect、change-writer、test-writer（中英文）新增知识加载、引用与冲突裁决口径。

- **目标环境**：`test`（登记表 `proposal_default_env: test`；用户要求「部署到本机全局」，决策 C06）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自为人类确认点，须用户逐次明确授权；`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.17 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`。不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净；未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
3. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.16`（未发布到 npm）。候选为下一 patch `0.16.17`，执行 `npm view @miniidealab/openlogos@0.16.17 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.17`，由脚本一次更新全部版本载体并重算 `cli/asset-manifest.json`，**禁止手改** manifest。`cli/src/lib/local-release-candidate.ts` 的回滚版本应为 `0.16.16`；不符时改为 `0.16.16`，并在部署记录说明。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.17]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：企业知识资源。企业的业务规则、术语、外部系统约束与合规要求可沉淀为 `logos/resources/knowledge/<module>-KXX-<slug>.md` 条目（原文放 `logos/resources/reference/knowledge/`），经 `deltas/knowledge/` 与场景同批合并；场景在「适用业务约束」章节按 `KXX` / `KXX-Rn` 引用。
   - **Added**：change-lint 校验知识引用、编号重复、禁止删除已合并条目与退役 ID 冻结以及条目结构有效性（5 个 violation、1 个 warning）。
   - **升级提示**：没有知识条目的项目行为不变；Skill 与规范副本的新口径需在各项目执行 `openlogos sync` 才生效。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括本提案的 UT-S45-01～UT-S45-20、ST-S45-01～ST-S45-05，既有 S35 change-lint、S37 条目守恒、S09 merge、S18 资源索引补录全部用例，以及 UT-S19-46（版本身份）、UT-S19-49（asset-manifest 自洽）。版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 为 `0.16.17`；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256；回滚制品由脚本从当前全局安装打包，计划时应为提交 `5f230b3` 的 0.16.16 安装态；
   - 部署前账本 `test.current_ref` 为 `5f230b3deb0da8eb693722af5f869edb13eb7a41`（0.16.16，deploy `51e480f6`），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：本提案修改了根规范 `spec/directory-convention.md`、`spec/change-management.md`、`spec/cli-json-output.md` 与 5 个 Skill 的中英文文档。在主工作树执行一次 `openlogos sync` 并读回：上述规范与 Skill 的 `logos/` 副本与全局安装包内同名文件逐字节一致；AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳；sync 产生的托管文件变化随部署记录一起由流程提交，不 push；若 sync 再次向 `.claude/settings.json` 追加重复的 SessionStart 条目（已知缺陷），按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后才执行 smoke。
4. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.17 企业知识安装态 smoke（SMOKE-core-318～320）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是**提交 `5f230b3` 的 0.16.16 安装态**（不含企业知识能力），处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，复核 `--version` 为 `0.16.16`；账本记 `result=failed`，不推进。
- **成功部署后要回退**：执行 `openlogos deploy --env test --rollback`，回到 `previous_ref`（`5f230b3…`，该提交含 `scripts/deploy-local.mjs`）。回退后用回退到的版本在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。已写入的 `logos/resources/knowledge/` 条目在 0.16.16 下不再被校验，`deltas/knowledge/` 会被判 `delta_path_invalid`。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：既有配置、文件格式与命令输出只增不改。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos）；其他项目的 Skill 与规范副本由用户在各项目执行 `openlogos sync` 刷新。

### 追溯

- 场景：S45「S45：企业知识沉淀与场景引用」Step 1～11、EX-45.1～EX-45.11。
- 需求：`core-01-requirements.md`「S45: 企业知识沉淀与场景引用」S45-AC-01～S45-AC-13。
- 测试：UT-S45-01～UT-S45-20、ST-S45-01～ST-S45-05；安装态 smoke：SMOKE-core-318～SMOKE-core-320，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 本提案：enterprise-knowledge-base（决策 C06）。

## OpenLogos 0.16.18 本机测试环境发布（knowledge-direct-intake）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。

### 部署目标与授权边界

把本提案实现的企业知识直接录入能力（场景 S45 Step 12～19，功能规格 §2.103）装进本机全局安装态。行为差异：

- 新增 `openlogos knowledge apply / index / check / list / show / refs` 命令组：只录入资料时不需要活跃提案，apply 在落盘前校验整批、不通过零写入，写入复用 baseline-on-touch 的批次提交与恢复原语（事务存储在 `logos/.openlogos-runtime/knowledge-apply/`）；新增 `TAGS.md` 标签表（三态）、`INDEX.md` 总索引与启用标记 `.tags-enabled`。
- change-lint L10 采用含标签判据的条目有效性，新增 violation `knowledge_tag_unknown`、`knowledge_tags_missing`、`knowledge_apply_incomplete`；没有知识条目、从未启用标签表的项目输出不变。
- `openlogos status` / `next` 的文本输出在知识检查有问题时追加提示行（JSON 不变）；`openlogos change` 的提案骨架新增 `deltas/knowledge/`；资源索引扫描不收录 `TAGS.md`、`INDEX.md`。
- guard 阻断文件工具写知识目录时的提示增加「录入企业知识请使用 `openlogos knowledge apply`」；guard 引擎规则不变。
- 根规范 `spec/pretooluse-guard.md`、`spec/directory-convention.md`、`spec/cli-json-output.md` 与 Skill prd-writer、product-designer、scenario-architect、change-writer、test-writer（中英文）改为直接录入与 `knowledge list` 加载口径。

- **目标环境**：`test`（登记表 `proposal_default_env: test`；决策 C05：用户已明确提案默认环境即「新提案默认要部署」）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自为人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）；`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.18 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`。不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净；未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
3. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.17`（未发布到 npm）。候选为下一 patch `0.16.18`，执行 `npm view @miniidealab/openlogos@0.16.18 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.18`，由脚本一次更新全部版本载体并重算 `cli/asset-manifest.json`，**禁止手改** manifest。`cli/src/lib/local-release-candidate.ts` 的回滚版本应为 `0.16.17`；不符时改为 `0.16.17`，并在部署记录说明。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.18]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：`openlogos knowledge apply`——只录入企业资料时不需要立案：把候选条目、标签表与原文放在项目外临时目录，一条命令校验并录入；任一检查不通过整批拒绝、一个字节不写。
   - **Added**：`openlogos knowledge index / list / refs / check`——总索引、按模块与标签筛选（含活跃提案的知识 delta）、按规则反查场景、全库诊断；`TAGS.md` 标签表支持别名与疑似同义提示。
   - **Changed**：change-lint 在标签表启用后拒绝引用标签不在表中的知识条目；`openlogos change` 的提案骨架包含 `deltas/knowledge/`。
   - **升级提示**：没有知识条目的项目行为不变；已有条目的项目在首次 `knowledge apply`（或 `knowledge apply --init-tags`）时自动生成标签表；Skill 与规范副本的新口径需在各项目执行 `openlogos sync` 才生效。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括本提案的 UT-S45-21～UT-S45-43、ST-S45-06～ST-S45-10，S45 既有 UT-S45-01～UT-S45-20、ST-S45-01～ST-S45-05，既有 baseline-on-touch 批次提交与恢复全部用例、baseline-seed 提交锁与读锁区间全部用例（原语改为接受目录 / 锁路径参数后须保持原行为），既有 S35 change-lint（violation code 计数锚随新增三个 code 更新）、S37 条目守恒、S09 merge、S18 资源索引补录、S05 / S11 的 golden 基线、guard 全部用例，以及 UT-S19-46（版本身份）、UT-S19-49（asset-manifest 自洽）。版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 为 `0.16.18`；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256；回滚制品由脚本从当前全局安装打包，计划时应为提交 `fba2951` 的 0.16.17 安装态；
   - 部署前账本 `test.current_ref` 为 `fba29517f1c76305d9f9722a2084ce2ddabe2915`（0.16.17，deploy `30396a5b`），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：本提案修改了根规范 `spec/pretooluse-guard.md`、`spec/directory-convention.md`、`spec/cli-json-output.md` 与 5 个 Skill 的中英文文档，并修改了 guard 阻断提示。在主工作树执行一次 `openlogos sync` 并读回：上述规范与 Skill 的 `logos/` 副本、`.claude/openlogos/bin/` 下的托管 guard 副本与全局安装包内同名文件逐字节一致；AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳；sync 产生的托管文件变化随部署记录一起由流程提交，不 push；若 sync 再次向 `.claude/settings.json` 追加重复的 SessionStart 条目（已知缺陷），按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后才执行 smoke。
4. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.18 企业知识直接录入安装态 smoke（SMOKE-core-321～323）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是**提交 `fba2951` 的 0.16.17 安装态**（含 S45 企业知识首版，不含直接录入），处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，复核 `--version` 为 `0.16.17`；账本记 `result=failed`，不推进。
- **成功部署后要回退**：执行 `openlogos deploy --env test --rollback`，回到 `previous_ref`（`fba2951…`，该提交含 `scripts/deploy-local.mjs`）。回退后用回退到的版本在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。已用 apply 录入的条目在 0.16.17 下仍可被校验与引用；`TAGS.md`、`INDEX.md` 在 0.16.17 下不参与校验（功能规格 §2.103.14），旧版资源索引扫描若登记了这两个文件，重新升级后删除登记即可。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：既有配置、文件格式与命令 JSON 输出只增不改。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos）；其他项目的 Skill 与规范副本由用户在各项目执行 `openlogos sync` 刷新。

### 追溯

- 场景：S45「S45：企业知识沉淀与场景引用」Step 12～19、EX-45.12～EX-45.21。
- 需求：`core-01-requirements.md`「S45: 企业知识沉淀与场景引用」S45-AC-14～S45-AC-25。
- 测试：UT-S45-21～UT-S45-43、ST-S45-06～ST-S45-10；安装态 smoke：SMOKE-core-321～SMOKE-core-323，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 本提案：knowledge-direct-intake（决策 C05）。

## OpenLogos 0.16.19 本机测试环境发布（fix-phase-banner-api-false-missing）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。
>
> **版本与回滚目标的取值规则（delta-r1 F3）**：下文的 `0.16.19`、`0.16.18`、提交 `86e3c63` 都是**规划值**。实际执行时统一使用：**候选版本** = 第「部署前置与版本」第 3 条复核后实际选定的版本；**回滚版本 / 回滚目标** = 部署前环境账本中 `test.current_ref` 对应的安装态与其版本。升版命令、CHANGELOG 标题、`--version` 断言、回滚常量、回滚证据与部署记录一律取这两个实际值，并在部署记录写明它们与规划值是否一致。

### 部署目标与授权边界

把本提案对 SessionStart 阶段横幅 API 阶段判定的修复（场景 S11「per-scenario 覆盖判定的权威口径与 SessionStart 同口径约束」约束 5 / 5a、EX-11.26）装进本机全局安装态。行为差异：

- 插件模板 `openlogos-phase` 的 API 分支不再调用 `check_scenarios_complete`、不再输出逐场景 `(incomplete: missing …)`；SessionStart 既有的 `openlogos status --format json` 结果可用时按 initial 模块的 `phase_progress["phase.3-2-api"]` 判定，不可用时降级为 `logos/resources/api/` 是否为空。
- 场景时序、测试用例两个逐场景调用点、CLI 命令、JSON 字段与退出码均不变。
- 修复只在安装包里的插件模板进入下游项目后生效：下游项目需执行 `openlogos sync` 刷新 `.claude/openlogos/bin/openlogos-phase` 等部署副本。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自为人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）；`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.19 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`。不改写其他仓库（包括 runlogos）；runlogos 的横幅在其执行 `openlogos sync` 后才换上修复。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净；未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。`.claude/` 与 `logos/resources/verify/` 下的已跟踪文件以 `git add -u -- <path>` 暂存。
3. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.18`（未发布到 npm）。候选为下一 patch `0.16.19`，执行 `npm view @miniidealab/openlogos@0.16.19 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs <候选版本>`（规划值 `0.16.19`），由脚本一次更新全部版本载体并重算 `cli/asset-manifest.json`，**禁止手改** manifest。`cli/src/lib/local-release-candidate.ts` 的回滚版本应为部署前 test 当前安装的版本（规划值 `0.16.18`）；不符时按实际值修正，并在部署记录说明。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [<候选版本>]` 条目（规划值 `## [0.16.19]`），注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Fixed**：SessionStart 阶段横幅在 API 阶段不再按场景报 `missing`（API 按业务领域分文件，天然不带场景编号）；改为按 initial 模块的 API 进度判定，多模块项目中其他模块的 API 文件不会遮蔽仍需 API 的模块。
   - **升级提示**：下游项目执行 `openlogos sync` 后横幅生效。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括本提案的 UT-S11-111～UT-S11-115、修改后的 UT-S11-82 与 ST-S11-47，既有 UT-S11-83～UT-S11-85、S11 SessionStart 横幅相关全部用例（去排他措辞、消费 status 结构化状态）、guard / 插件模板分发与 asset-manifest 自洽用例（UT-S19-46、UT-S19-49）。版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于候选版本（规划值 `0.16.19`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256；回滚制品由脚本从当前全局安装打包，即部署前 test 的当前安装态（计划时为提交 `86e3c63` 的 0.16.18）；
   - 部署前先读取账本 `test.current_ref`（计划时为 `86e3c6322e8227ab2f5bfd7e90d6f5905c11207e`，0.16.18，deploy `183195a1`；若其间有其他提案部署，以读到的实际值为准并写入部署记录），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：本提案修改了插件模板 `plugin/bin/openlogos-phase`。在主工作树执行一次 `openlogos sync` 并读回：`.claude/openlogos/bin/openlogos-phase` 与全局安装包内 `claude-plugin-template/bin/openlogos-phase` 及仓内源模板逐字节一致；AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳；sync 产生的受版本控制托管文件变化随部署记录一起由流程提交，不 push；若 sync 改动 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后才执行 smoke。
4. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.19 SessionStart 横幅 API 阶段安装态 smoke（SMOKE-core-324～325）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

回滚目标是**部署前账本 `test.current_ref` 对应的安装态**（计划时为提交 `86e3c63` 的 0.16.18，不含本修复），处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，复核 `--version` 等于回滚版本（规划值 `0.16.18`）；账本记 `result=failed`，不推进。
- **成功部署后要回退**：执行 `openlogos deploy --env test --rollback`，回到 `previous_ref`（即部署前读到的 `test.current_ref`，计划时为 `86e3c63…`，该提交含 `scripts/deploy-local.mjs`）。回退后用回退到的版本在本仓执行一次 `openlogos sync`，或以 git 恢复 sync 前的托管文件。回退后横幅恢复为 API 逐场景判定（已知误报）。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：只改 SessionStart 探测脚本的判定，不读写任何持久数据。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改写其他仓库（包括 runlogos）；其他项目的插件副本由用户在各项目执行 `openlogos sync` 刷新。

### 追溯

- 场景：S11「per-scenario 覆盖判定的权威口径与 SessionStart 同口径约束」约束 5 / 5a / 6、EX-11.7、EX-11.26。
- 测试：UT-S11-82、UT-S11-111～UT-S11-115、ST-S11-47；安装态 smoke：SMOKE-core-324～SMOKE-core-325，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 本提案：fix-phase-banner-api-false-missing（决策 C02）。

## OpenLogos 0.16.20 本机测试环境发布（verification-history）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync`、本仓历史目录的入库方式与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。
>
> **版本与回滚目标的取值规则**：下文的 `0.16.20`、`0.16.19`、提交 `000ac05` 都是**规划值**。实际执行时统一使用：**候选版本** = 「部署前置与版本」第 3 条复核后实际选定的版本；**回滚版本 / 回滚目标** = 部署前环境账本中 `test.current_ref` 对应的安装态与其版本。升版命令、CHANGELOG 标题、`--version` 断言、回滚常量、回滚证据与部署记录一律取这两个实际值，并在部署记录写明它们与规划值是否一致。

### 部署目标与授权边界

把本提案的验收历史能力（功能规格 §2.104）装进本机全局安装态。行为差异：

- verify / smoke 每次进入执行的运行写中央索引 `logos/resources/verify/history/<run_id>.json`；有活跃提案时另写 `logos/changes/<slug>/verify-runs/<run_id>/`；`verify.history.raw_in_proposal: false` 时原文写本机运行态目录。
- 新增 `openlogos history list` / `openlogos history show <run_id>`；verify / smoke 的 JSON 新增 `data.history`。
- 共用 `acceptance-report.md` 与共用 smoke 报告改在最终门禁之后写出一次；同一结果路径的并发运行由后到者以 `RESULT_PATH_BUSY` 拒绝。
- 最新报告、结果文件与 PASS / FAIL 标记的路径与格式、部署账本结构不变。

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD；由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自为人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）；`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.20 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`。不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片实现并提交，`openlogos verify` PASS；`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净；未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。`.claude/` 与 `logos/resources/verify/` 下的已跟踪文件以 `git add -u -- <path>` 暂存。
3. **本仓历史目录入库**：本仓 `.gitignore` 的 `/logos/resources/*` 会排除 `logos/resources/verify/history/`。随验收报告一起提交时，以 `git add -f -- logos/resources/verify/history/` 暂存本提案期间产生的历史文件（只暂存该目录，不改 `.gitignore`）；部署后 smoke 产生的历史随部署记录提交时同样处理。
4. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.19`（未发布到 npm）。候选为下一 patch `0.16.20`，执行 `npm view @miniidealab/openlogos@0.16.20 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
5. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs <候选版本>`（规划值 `0.16.20`），由脚本一次更新全部版本载体、回滚常量并重算 `cli/asset-manifest.json`，**禁止手改** manifest。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [<候选版本>]` 条目（规划值 `## [0.16.20]`），注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：verify / smoke 验收历史（中央索引、提案运行目录、可选本机原文）与 `openlogos history list` / `show`；verify / smoke JSON 的 `data.history`；配置项 `verify.history.raw_in_proposal`。
   - **Changed**：共用验收报告与 smoke 报告在最终门禁之后写出（改判场景下报告与命令结果一致）；同一结果路径并发运行时后到者以 `RESULT_PATH_BUSY` 拒绝。
   - **升级提示**：历史目录随项目正常提交纳入；路径被忽略时以 `git add -f` 纳入；本版本之前的运行不回填。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括本提案的 UT-S13-141～UT-S13-156、ST-S13-38～ST-S13-39、UT-S19-100～UT-S19-107、ST-S19-34；S13 / S19 既有用例（报告写出时机调整后的零回归由 UT-S13-152、UT-S19-105 锚定）；verify / smoke golden；asset-manifest 自洽用例。版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于候选版本（规划值 `0.16.20`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256；回滚制品由脚本从当前全局安装打包，即部署前 test 的当前安装态（计划时为提交 `000ac05` 的 0.16.19）；
   - 部署前先读取账本 `test.current_ref`（计划时为 `000ac05634cbd606a2c61ee378e8cf2866ff7e81`，0.16.19，deploy `1e666d71`；若其间有其他提案部署，以读到的实际值为准并写入部署记录），部署成功后它成为 `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`，读回 `logos/spec/test-results.md`、`logos/spec/directory-convention.md`、`logos/spec/cli-json-output.md` 与根 `spec/` 同名文件逐字节一致；AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳；受版本控制的托管文件变化随部署记录一起提交，不 push；若 sync 改动 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后才执行 smoke。
4. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.20 验收历史安装态 smoke（SMOKE-core-326～327）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」；
   - 本次 smoke 自身会在本仓写一条 smoke 历史，随部署记录提交时按「部署前置与版本」第 3 条以 `git add -f` 纳入。

### 失败处置与回滚

回滚目标是**部署前账本 `test.current_ref` 对应的安装态**（计划时为提交 `000ac05` 的 0.16.19，不含本能力），处置按通用方案第五节，本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，复核 `--version` 等于回滚版本（规划值 `0.16.19`）；账本记 `result=failed`，不推进。
- **成功部署后要回退**：执行 `openlogos deploy --env test --rollback`，回到 `previous_ref`（即部署前读到的 `test.current_ref`）。回退后用回退到的版本在本仓执行一次 `openlogos sync`。回退后不再写新历史；已写出的历史文件保留，旧版本 CLI 不读取也不受其影响。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：只新增历史文件与查询命令，不改写既有文件格式。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`；不改写其他仓库（包括 runlogos）。

### 追溯

- 功能规格：§2.104；架构：「五十八、验收历史留存与查询」；场景：S13「验收历史留存与查询时序（verification-history）」、S19「smoke 验收历史留存（verification-history）」。
- 测试：UT-S13-141～UT-S13-156、ST-S13-38～ST-S13-39、UT-S19-100～UT-S19-107、ST-S19-34；安装态 smoke：SMOKE-core-326～SMOKE-core-327，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 本提案：verification-history（决策 C02）。

## OpenLogos 0.16.21 公开发布方案（npm / GitHub Release / 官网，含官网文档补齐）

### 部署目标、版本与授权

- 公开目标为登记表 `prod` 对应的 npm registry（`@miniidealab/openlogos` 的 `latest`）、GitHub Release 和 Cloudflare Pages 官网 `openlogos.ai`。官网文档与 `/releases` 随同一 tag 的 `.github/workflows/publish.yml` 部署。沿用既有公开发布链路和 `.github/workflows/ci.yml`，无数据迁移。
- 本机目标为 npm 全局，从本地构建的 0.16.20 切换为 registry 制品。0.16.8～0.16.20 均为本机全局发布，其能力合并到公开版本，既有本机部署记录照常保留。
- 实际发布版本记为 V，初始为 `0.16.21`；档 B2 前滚时在确认候选版本号与 tag 均未使用后递增 patch。升版、CHANGELOG 章节、英文摘要键、tag、安装和 smoke 均以实际 V 为准。公开回滚目标为已发布的 `0.16.7`，部署前须冻结该版本的 registry tarball。
- C01～C03 确定公开发布范围、环境、回滚目标与官网中英文文档范围。按 C10，用户以 `openlogos next --auto` 启动时，driver 可在已有授权内执行合并、验收、推送 master 和 tag、档 C 官网补做、smoke、归档及最终推送。手动模式按项目规则取得相应授权。档 D 的 npm 指针调整和弃用须用户另行确认。部署审批或晋级硬红线继续生效。

### 发布前置与冻结事实

1. 规格合并、代码切片已完成且 `openlogos verify` 通过。升版使用 `node cli/scripts/bump-version.mjs <V>` 并由生成器重算 asset manifest。核对 `cli/package.json`、lockfile 根包、五份插件 manifest、asset manifest 与本机候选常量均为 V。CHANGELOG 的 `## [<V>]` 面向从 0.16.7 升级的用户汇总 Added / Changed / Fixed 与升级提示，含各项目执行 `openlogos sync`、多模块启用条件和历史目录入库。0.16.8～0.16.20 的旧节仅在首行补内容归并说明。官网补齐提案所列中英文 CLI、规范、概念及 Skill 页面和侧边栏，新增 V 的英文摘要。发布说明与网页的事实来源按 C09 核对，来源差异记录在部署记录。
2. 在部署前重新读出并冻结实际值。记录 npm `dist-tags`（规划时 `latest=0.16.7`，同时留存 `old` 当前值）、0.16.8～0.16.21 或实际 V 的 registry 查询结果、远端 `v0.16.*` tag、`origin/master` 与待发布 HEAD 完整提交号及超前数、本机 `openlogos` 入口及 realpath、npm 全局 prefix、`--version`、`openlogos env list --format json` 中 test 与 prod 的状态。0.16.8～0.16.20 与 V 应逐个得到 E404，且待推 tag 不存在；网络、权限错误不视为 E404。冻结值与规划不符时先核对原因，版本或 tag 已占用时停止本次推 tag。
3. 从 registry 执行 `npm pack @miniidealab/openlogos@0.16.7`，在 `cli/rollback/miniidealab-openlogos-0.16.7.tgz` 保存制品，核对包名、版本及 registry integrity，记录 SHA-256 与绝对路径。在回装前用冻结值复核散列。其他历史制品照旧保留。
4. 本仓 `logos/resources/*` 受忽略规则影响。验收提交用 `git add -f -- logos/resources/verify/history/` 纳入中央历史文件，核对暂存清单包括已存在的 `20261122T073657634Z-smoke-d29cdf.json` 和本次已产生的索引记录。发布后的 smoke 索引进入后续流程提交。

### 推 tag 前四道门（C04、C05）

官网构建使用 Node.js `>=22.12.0`，具备 Python 3、`fonttools` 与 `brotli`。CLI 的 Linux 测试与打包使用 Node 20。

1. **门 ① 本地全绿**。在 `cli/` 执行 `npm run lint`、`npx tsc --noEmit`、全量 `npm test` 和 `npm run build`。在 `website/` 执行 `npm ci`、`npm run build`，确认中英文新页与侧边栏进入构建产物。
2. **门 ② Linux 干净克隆全量预演**。从冻结提交干净克隆，同一提交供两容器阶段执行。
   - CLI 阶段使用 Docker `node:20`，安装 `sqlite3` 和 C 编译器，以非 root 用户执行。进入 `cli/`，按 publish.yml 顺序运行 `npm ci` → 全量 `npm test` → `npm run build` → CLI、插件、CHANGELOG 版本一致性校验和 Release 正文提取 → `npm pack`。再执行 lint 和 `tsc --noEmit`。核对包内 `dist/**/*.js` 均有对应 `cli/src/**/*.ts`、asset manifest 自洽，且含 `dist/commands/knowledge.js`、`dist/commands/history.js`、`dist/commands/branch.js`、`dist/lib/verification-history.js`、`dist/lib/result-path-lock.js`。Release 正文应包含从 0.16.7 升级指引，且无「未发布到 npm」。
   - 官网阶段使用 Docker `node:22.12.0` 并装齐官网构建依赖，在 `website/` 执行 `npm ci` 与 `npm run build`。预演时 V 尚未发布，公网 latest 等于 V 的核对由正式工作流执行。
   - 留存两个镜像摘要、执行 uid、提交号、工具版本、各步退出码、全量测试及 skip 摘要、包内容与 SHA-256。缺工具、全量测试失败、包内容不符或官网构建失败均停止推送。因夹具缺失造成跳过的本次能力用例须补齐夹具后重验。
3. **门 ③ master 快进与双 job 验证**。确认 `origin/master` 是冻结提交的祖先，再把本地 master 快进至 `feat/ontology-layer` 的冻结提交并推送 master。记录同一提交的 GitHub CI run ID 和 `Lint & Test`、`Windows regression` 的结论；两者均为 success 才能推 tag。远端已推进且无法快进时停止，保留远端现状。
4. **门 ④ 发布凭据**。使用 `miniidealab` 的授权身份执行 `gh secret list`，只检查 `NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 的存在性。缺任一项则停止推 tag。若现行发布工作流相较上次验证过的公开发布恢复流程有变化，按 0.16.0 已合并方案的「档 C 恢复演练」验证补做路径，演练止于读取与本地构建。

### tag 驱动发布与监视

四道门通过后，在 CI 验证的同一提交创建并推送 annotated tag `v<V>`。监视该 tag 的 publish.yml run，记录 run ID、提交与步骤结论。工作流依次完成构建与校验、`npm publish --provenance`、GitHub Release、官网发布数据生成与 Cloudflare Pages 部署。

发布证据接受原 run 全步骤 success，或原 run 的 `Publish` success 加档 C 逐步补做证据。两种路径都要核验 registry、GitHub Release 与官网同源，并在落标后通过 SMOKE-core-328～333 和该节复用用例。档 C 的产物与命令证据独立记录，原 run 的结论按实际记录。

### 失败处置与回滚

已推送的 tag 保留。先按 registry 对 V 的实际查询结果判定分档；网络或权限错误时暂停，等得到可判定结果。

| 档位 | 触发 | 处置 |
|---|---|---|
| A | 推 tag 前任一门失败 | 停止推 tag。修正文档、发布说明或 runner 后重新验收并重走四道门。需要改变 CLI 行为时另立修复提案。 |
| B1 | 已推 tag，V 经核实未进入 registry，同一冻结提交遇外部瞬态故障 | 重跑前再次确认 V 返回 E404，再重跑原 run。 |
| B2 | 已推 tag，V 经核实未进入 registry，修复需要改文件 | 保留旧 tag 并标注未发布事实。用升版脚本取下一个未占用 patch，更新该版 CHANGELOG 和英文摘要，执行验收与四道门后推新 tag。 |
| C | registry 已有 V，Release 或官网步骤失败，含 registry 传播延迟导致的官网 latest 校验失败 | 禁止重跑原 run 或其 job。按 0.16.0 已合并的「档 C 受控补做」先验 provenance 的 tag 与提交、下载并记录 registry tarball 的 SHA-256；GitHub Release 先查询，再补建或补附件，正文取 tag 上 CHANGELOG 的 V 节。官网在同一 tag 上执行 `npm ci`、`npm run generate:releases -- --strict`、build 和 latest 校验，经相应授权部署。缺少原 run 的 `Publish` success 证据或制品身份校验失败时暂停落标。 |
| D | 公开发布后发现严重缺陷 | 经用户另行确认，将 npm `latest` 回指 0.16.7、弃用 V，撤销错误 Release 的 latest 状态并复核当前版本，在 Cloudflare Pages 回到上一个确认的部署。本机凭冻结 SHA-256 校验后用绝对路径回装 0.16.7 tarball。保留已发布版本与 tag，修复另走下一 patch。仅官网文档有误时，走官网修正，npm 指针保留。 |

### 发布后同步、环境账本与本机切换（C06）

1. 公网制品核对通过后，在 `website/` 执行 `npm run generate:releases -- --strict`，校验 `website/src/data/releases.json` 的 `latestVersion` 等于 V 并提交。若 registry 传播未完成，等同步后重新生成。
2. 在 `logos/resources/verify/deployment-report.md` 追加标题含 `release-0-16-21` 的一节。节首两行依次为 `public_release_version: <V>`、`public_release_commit: <tag 提交完整 SHA>`。记录部署前冻结值、0.16.7 回滚制品 SHA-256、四道门、发布 run 或档 C 证据、registry tarball SHA-256、Release/官网制品证据及后续本机切换与 smoke 结果。
3. 执行 `openlogos deploy-done --env prod --ref v<V>`，核对 `DEPLOY_DONE` 与 prod 账本里的环境和 ref；随后运行 `openlogos smoke --env prod` 前，完成本机全局切换并验明 CLI 来源。正式 smoke 回填结果、`env_evidence`、`verified` 与历史索引路径；本次要求执行的用例全部通过才可认定 smoke 完成。
4. 从 registry 执行 `npm install -g @miniidealab/openlogos@<V>`。新 shell 确认入口 realpath 在全局安装包内、`--version` 等于 V、包内 asset manifest 自洽并与 registry tarball 同源。比较随包 guard 模板 `claude-plugin-template/bin/guard-check` 与本仓托管副本 `.claude/openlogos/bin/guard-check` 的 SHA-256；不同则按既有同步机制执行 `openlogos sync` 并读回复核。安装或身份校验失败则凭绝对路径回装已冻结的 0.16.7 制品。此切换使用 registry 字节，test 环境账本保留原部署，部署记录写明实际 `test.current_ref` 和原因。

### 追溯

- 来源提案 `release-0-16-21` C01～C10，复用「OpenLogos 0.16.7 公开发布方案（npm / GitHub Release / 官网，含官网文档补齐）」与 0.16.0 的档 C 实操细则。
- `core-smoke-test-cases.md`「OpenLogos 0.16.21 公开发布 smoke（SMOKE-core-328～333）」及其复用用例。

## OpenLogos 0.16.22 Windows 公开升级修复发布方案

目标为 prod。冻结发布提交 V 的 tag、npm dist-tags、当前生产站点部署标识，并下载及校验 0.16.21 官方回滚 tarball。沿用「OpenLogos 0.16.21 公开发布方案」的本机、非 root Linux 干净克隆、GitHub Linux 与 Windows CI、凭据四门及档 A～D。npm 版本与 tag 均空闲才可发布。发布后需要回退 npm 最新指针或弃用版本时，由用户另行确认。

### Windows 前置门

真实 Windows 回归模拟旧版已安装的环境。测试使用一次性 npm prefix 和可恢复的用户级 Path 夹具。通过 npm 安装候选包，再按相同用户环境在新 CMD 运行裸 `openlogos --version`。覆盖用户 Path 可修复的旧入口，以及机器级入口或当前目录遮蔽。后者须报告实际路径并核实绝对目标入口。保存版本、入口路径、退出码和 Path 前后证据。缺 Windows 执行证据时暂停打 tag。

### 发布、同步与回滚

在双 CI 成功的同一提交创建并推送 annotated tag。确认官方 npm 目标版本、可下载 tarball 和来源证明，GitHub Release 附件同源。官网中英文升级说明提供指定官方源的命令与 Windows 升级脚本，脚本属于同一提交。官网生成数据因 registry 传播过早读到旧版时沿用档 C，等待正式制品可取后补做站点。npmmirror 滞后时调用其现有同步通道并分别复核 `latest` 和 tarball URI，发布说明明确实际可用的来源。

将部署证据、官网发布数据和 Windows 验收状态写入仓库，依据实际 prod ref 落部署标记。公网 smoke 按现行门禁运行。公开回滚保留已发 tag，回退目标为 0.16.21 和上一生产站点。

## 公开 tag 发布的 Windows 公网升级就绪门

### 适用范围与任务顺序

本节适用于 `.github/workflows/publish.yml` 处理的每次公开版本 tag。沿用生产发布前的候选制品验证。从本次 tag 提取目标版本 V，版本校验继续绑定 tag、候选制品与发布提交。tag 发布的顺序为官方 npm 发布、真实 Windows 双源就绪检查、公开 GitHub Release 与部署新版官网。公开 Release 和官网部署都以同一 tag、同一发布提交的双源检查成功为前置。任一来源失败、取消、跳过或缺失结果时，公开分发保持待就绪。官网继续校验生成的最新版本等于 V。

官方 npm `latest` 在发布成功后可能先对外可见。此时版本处于公开分发待就绪，官方源和镜像均通过 Windows 验收后才可宣告就绪。

### 真实 Windows 双源检查

1. 分别在真实 Windows 上校验 npm 官方源 `https://registry.npmjs.org/` 和 npmmirror `https://registry.npmmirror.com/`，各用独立临时前缀和 npm 缓存。先从官方源安装 `@miniidealab/openlogos@0.16.7` 并核对该前缀的旧入口版本。
2. 对各自来源执行 `npm install -g @miniidealab/openlogos@latest`，显式指定本臂的 registry、包作用域 registry 和原安装前缀，优先获取在线数据。registry 查到 `latest=V` 只表明可以尝试升级。就绪由实际安装与 CMD 输出裁决。
3. npm 升级返回 0 后读取安装包的名称及版本。在隔离工作目录和临时前缀优先的进程级 PATH 下启动新 CMD，核对命中的入口按 Windows 路径解析后与该前缀内 npm 安装的 `openlogos.cmd` 为同一文件，并运行裸 `openlogos --version`。实际安装的包必须为 `@miniidealab/openlogos`，包版本和 CMD 输出必须均为 V，CMD 检查的退出码必须为 0。检查过程只调整验收进程的 PATH，结束后清理临时前缀和缓存。
4. 每源使用自验证任务开始起最多 15 分钟的总预算进行准备、等待和验证，单次查询、安装和 CMD 调用均受剩余预算约束。镜像返回旧版或暂时不可达时等待同步并在预算内重试。重试一次升级时重新核对该次前缀的旧版起点。截止仍未得到 V 的实际安装和 CMD 证据，或入口断言失败时，该来源失败。日志至少包含 tag、提交、来源、升级前版本、最后观测的 `latest`、实际包版本、CMD 入口及版本和失败阶段中的可得项。

### 制品交接和恢复

将打好的 tarball、对应 tag 的发布说明及制品校验值在 npm 发布前留存供后续任务使用。公开 Release 附件使用同一份 tarball，官网以同一 tag 构建。同步失败后重试 Windows 验证及未完成的分发任务，复用已成功发布的版本与同源制品。沿用档 C 补做公开分发时，同样核对同一 tag 和提交的双源 Windows 成功证据，缺少证据先补跑就绪检查。重试分发时，已公开的同 tag Release 及附件先核对身份和字节，再继续未完成的官网部署。制品身份不符或已发布结果不确定时保持待就绪，按既有 registry 与来源证明核验流程处置。

### 追溯

- 提案 `windows-latest-release-gate` C01、C02。沿用 S19 的 Windows 候选包回归及当前发布来源核验。
- UT-S19-110～UT-S19-112、ST-S19-37。

## OpenLogos 0.16.23 本机测试环境发布（fix-smoke-runner-discovery-overflow）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。
>
> **版本与回滚身份的取值规则**：下文的 `0.16.23`、`0.16.22`、`0.16.20`、提交 `307579d` 都是**规划值**。候选版本 = 「部署前置与版本」第 3 条复核后实际选定的版本，升版命令、CHANGELOG 标题与 `--version` 断言取它。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.22` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`。它是环境视图字段，由 CLI 在完整账本上计算：当前成功记录之前、最近一条成功且 ref 不等于 `current_ref` 的记录。`--rollback` 实际按同一口径取目标（`spec/environments.md` §7.1、§11.6） | 本次部署成功、其间无其他部署时为提交 `307579d`（0.16.20） | `openlogos deploy --env test --rollback` 的目标；执行前核对 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。部署前读到的 `test.current_ref`（计划时为 `307579db16`，0.16.20，deploy `0e07ad07`）单独记作审计信息，不作为回退目标的依据。若同一提交被连续部署，`previous_ref` 会跳过重复的提交，可能与部署前的 `current_ref` 不同。部署前全局安装态与账本 `test.current_ref` 的版本可以不同，两者都如实记录，不要求相等。

### 部署目标与授权边界

把本提案对 smoke runner 发现的修复（场景 S19「smoke runner / reporter / dispatcher 覆盖检查」中的「runner 发现的遍历规则」、默认 dispatcher 下零 runner 判定、EX-19.25）装进本机全局安装态。行为差异如下：

- `verify` 的 `smoke_precheck` 与 `smoke` 的覆盖预检在项目根搜索 runner 时不进入目录符号链接，遍历结果逐项累加，读不了的子目录跳过。项目内有指向大型构建产物的目录链接时，命令不再以 `RangeError` 崩溃。
- 本提案新增了 smoke 用例、`smoke.command` 为默认 dispatcher 且发现不到任何 runner 时，预检报 `smoke_runner_missing`，原先会误判 PASS。
- 一次 `verify` 只扫描一次项目根。诊断码、JSON 字段与退出码不变；不含目录链接的项目 `runners` 列表不变。
- 仓内 dispatcher `scripts/run-smoke.js` 不随 npm 包分发。它的修复在本仓执行 `openlogos smoke --env test` 时随源码生效，不经安装态。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自为人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.23 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos 与 markdown6）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
3. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.22`，即已公开发布的版本。候选为下一 patch `0.16.23`，执行 `npm view @miniidealab/openlogos@0.16.23 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs <候选版本>`（规划值 `0.16.23`）。由脚本一次更新全部版本载体与候选 / 回滚常量（回滚常量由脚本设为升版前的源码版本，规划值 `0.16.22`），并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [<候选版本>]` 条目（规划值 `## [0.16.23]`），注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Fixed**：项目内有指向大型构建产物的目录链接时，`verify` / `smoke` 搜索 smoke runner 不再以 `RangeError: Maximum call stack size exceeded` 崩溃；runner 搜索不进入目录符号链接，遍历结果不再受参数个数上限约束，读不了的子目录跳过。提案新增了 smoke 用例、默认 dispatcher 却找不到任何 runner 时，预检报 `smoke_runner_missing`，不再误判通过。
   - **Changed**：放在目录链接里的 runner 不再出现在 `runners` 列表中；`smoke.command` 直接写出其路径时仍照常执行。一次 `verify` 只扫描一次项目根。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S19-113～UT-S19-121、ST-S19-38～ST-S19-39；
  - S19 既有用例，尤其覆盖预检、切片 checkpoint 豁免与 smoke 门禁相关用例；不含链接项目的零回归由 UT-S19-117 锚定；
  - verify / smoke golden；asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于候选版本（规划值 `0.16.23`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256。回滚制品由脚本从当前全局安装打包，即部署前的全局安装态；从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息（计划时为 `307579db16`，0.16.20，deploy `0e07ad07`；若其间有其他提案部署，以读到的实际值为准）；
   - 部署成功后再次读取同一视图，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）；
   - 部署记录分列三项回滚身份：源码回滚常量、回执 `previous_version` / `previous_entry_sha256`、部署后视图的 `data.previous_ref`。部署前全局安装版本与 `test.current_ref` 的版本不同时如实写明，不视为失败。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件，与根 `spec/` 同名文件逐字节一致；
   - AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；
   - 若 sync 改动 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后才执行 smoke。
4. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.23 smoke runner 发现安装态 smoke（SMOKE-core-336～337）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」；
   - 本次 smoke 本身经修复后的仓内 dispatcher `scripts/run-smoke.js` 执行，可作为 dispatcher 修复在本仓的实际运行证据。本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。

### 失败处置与回滚

处置按通用方案第五节，各动作按上文「版本与回滚身份的取值规则」使用各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核恢复结果：全局 `--version` 等于回执 `previous_version`，入口 `dist/index.js` 的 SHA-256 等于回执 `previous_entry_sha256`。不以账本版本或源码回滚常量判定。账本记 `result=failed`，不推进。
- **成功部署后要回退**：先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（计划时为提交 `307579d` 的 0.16.20，不含本修复），再执行 `openlogos deploy --env test --rollback`，命令按同一视图口径取目标。视图值为 null 时，命令以既有错误 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退后用回退到的版本在本仓执行一次 `openlogos sync`。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：只改变 runner 发现的只读遍历与预检判定，不改写任何持久文件格式。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`；不改写其他仓库（包括 runlogos 与 markdown6）。markdown6 侧在用户授权后改用新安装态重新驱动，不属于本方案。

### 追溯

- 场景：S19「smoke runner / reporter / dispatcher 覆盖检查」（runner 发现的遍历规则、Gate 判定补充、EX-19.25）。
- 测试：UT-S19-113～UT-S19-121、ST-S19-38～ST-S19-39；安装态 smoke：SMOKE-core-336～SMOKE-core-337，以及通用的 SMOKE-core-268～SMOKE-core-271。
- 通用部署方案：「本机测试环境脚本部署（scripts/deploy-local.mjs）」。
- 本提案：fix-smoke-runner-discovery-overflow（决策 C01、C02）。

## OpenLogos 0.16.24 本机测试环境发布（verify-self-sufficient-cases）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执一律按通用方案第三～七节执行，不在本节复写。
>
> **版本与回滚身份的取值规则**：下文的 `0.16.24`、`0.16.23`、提交 `3095ac7` 都是**规划值**。候选版本 = 「部署前置与版本」第 3 条复核后实际选定的版本，升版命令、CHANGELOG 标题与 `--version` 断言取它。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.23` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、其间无其他部署时为提交 `3095ac7`（0.16.23） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。部署前读到的 `test.current_ref`（计划时为 `3095ac7bd8`，0.16.23，deploy `109579c5`）单独记作审计信息，不作为回退目标的依据。部署前全局安装态与账本 `test.current_ref` 的版本可以不同，两者都如实记录，不要求相等。

### 部署目标与授权边界

把本提案的 verify 自足能力（功能规格 §2.106）装进本机全局安装态。行为差异如下：

- `verify` 在执行任何预跑命令前，先校验 `verify.requirements` 结构（`verify_requirements_invalid`），再把活跃提案「验收标准」列出的环境要求与配置对账（`acceptance_requirement_undeclared`），最后预检环境（`verify_env_not_ready`）；任一失败都不启动测试。
- UT/ST 结果可带 `reason_code` / `detail`；活跃提案改动的 UT/ST 写非平台 skip 时报 `case_tier_mismatch`，平台跳过放行并单独列出；存量非平台 skip 只出警告 `unclassified_skipped_cases`。
- `openlogos change` 的 proposal 脚手架新增「验收标准」段；`change-lint` 缺段只警告、段非法报 `acceptance_criteria_invalid`。
- `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md「保护范围配置」条款改为与 guard 同口径。
- 未声明环境要求、验收标准未列条目、改动用例无 skip 的项目，verify 判定与退出码不变；smoke 全部判定不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C03）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`。部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自为人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.24 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos 与 markdown6）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **本仓配置已写入**：本仓 `logos/logos.config.json` 含 `verify.requirements.checks` 中的 `linux-nondump-cc`（本提案「验收标准」条目），verify 对账通过。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码、本仓配置与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
4. **版本事实复核**：读取 `cli/package.json` 当前版本，计划时为 `0.16.23`（本机全局版本，未发布到 npm）。候选为下一 patch `0.16.24`，执行 `npm view @miniidealab/openlogos@0.16.24 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录写明实际值。
5. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs <候选版本>`（规划值 `0.16.24`），由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [<候选版本>]` 条目（规划值 `## [0.16.24]`），注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：`verify.requirements`（环境变量、命令、检查命令）与预检，诊断 `verify_env_not_ready`；proposal「验收标准」段与对账诊断 `acceptance_requirement_undeclared`；UT/ST 结果的 `reason_code` / `detail` 与平台跳过列表。
   - **Changed**：活跃提案改动的 UT/ST 写非平台 skip 时 verify 判 FAIL（`case_tier_mismatch`）；存量非平台 skip 出警告 `unclassified_skipped_cases`；`[manual]` 改为「需要人参与」并以换版本判据判断；生成指令的保护范围条款只禁止直接修改 `guard` 字段与忽略规则文件。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-157～UT-S13-179、ST-S13-40～ST-S13-43、UT-S09-490～UT-S09-492、UT-S35-225～UT-S35-230、UT-S08-90～UT-S08-92；
  - S13 既有用例，尤其账本一致性、skip 有效通过（EX-7.4）、人工用例判定、预跑失败、模块范围、模块验收报告、沙箱执行与验收历史（含旧版历史记录的读取）；S14 `launch` 对模块验收报告的判定；未声明要求时的零变化由 UT-S13-169 锚定；
  - S35 既有 change-lint 用例、S09 脚手架与生成指令相关用例（含随文案更新的既有断言与基准）；
  - verify / smoke golden；asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道）。按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于候选版本（规划值 `0.16.24`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref` 记作审计信息；部署成功后再次读取，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件，与根 `spec/` 同名文件逐字节一致；
   - AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳，其中「保护范围配置」条款为新口径；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；
   - 若 sync 改动 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后才执行 smoke。
4. 经授权执行 `openlogos smoke --env test`：
   - 本次行为用例：「OpenLogos 0.16.24 verify 自足安装态 smoke（SMOKE-core-338 起）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。
   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。

### 失败处置与回滚

处置按通用方案第五节，各动作按上文「版本与回滚身份的取值规则」使用各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，不推进。
- **成功部署后要回退**：先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（计划时为提交 `3095ac7` 的 0.16.23，不含本能力），再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退后用回退到的版本在本仓执行一次 `openlogos sync`。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：结果账本与配置只新增可选字段，不改写任何既有持久文件。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`；不改写其他仓库（包括 runlogos 与 markdown6）。markdown6 侧按新规则迁移用例、RunLogos 侧识别新诊断码（RunLogos #35），均不属于本方案。

### 追溯

- 需求：AC-VERIFY-SELF-12；功能规格：§2.106；决策：C03。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.24 verify 自足安装态 smoke（SMOKE-core-338 起）」。

## OpenLogos 0.16.25 本机测试环境发布（smoke-manual-acceptance）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **版本与回滚身份的取值规则**：下文的 `0.16.25`、`0.16.24`、提交 `aa1d9fd` 都是**规划值**。候选版本 = 「部署前置与版本」第 3 条复核后实际选定的版本，升版命令、CHANGELOG 标题与 `--version` 断言都取它。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.24` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `aa1d9fd`（0.16.24） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。部署前读到的 `test.current_ref`（计划时为 `aa1d9fdd8e`，0.16.24，deploy `aefa9a8f`）单独记作审计信息，不作为回退目标的依据。

### 部署目标与授权边界

把本提案的冒烟阶段人工验收能力（功能规格 §2.107）装进本机全局安装态。行为差异如下：

- SMOKE 规格首格可带 `[manual]` / `[manual/<平台>]`。人工 SMOKE 不进自动集合、不要求 runner，整份文件只有人工行时不再触发全文回退；结果文件出现人工 SMOKE 时报 `manual_smoke_result_id`。
- 登记表环境条目可写 `manual_acceptance: {enabled, regression}`。开启后，smoke 在自动阶段通过时计算待验收清单：
  - 还有未记录的用例：`gate.result=PENDING`，账本写 `result=pending` 的 smoke 行；
  - 全部通过：PASS，`manual_passed=true`；
  - 有失败、清单无法确定或回归用例失效：FAIL。
- 新命令 `openlogos accept`（guard 受限）把人工结果写进本机账本，并绑定当前部署。
- next / status 新增驻留态 `awaiting-manual-acceptance`；archive 在环境已开启人工验收（即使本部署没有任何人工记录），或本部署已有人工记录时，以账本核对本部署自己的最近有效结论（`smoke_pass_expired`）；晋级只认未过期的通过记录。
- 生成指令硬红线新增「等待人工验收」。
- 未配置 `manual_acceptance`、没有人工用例的项目：所有命令的判定、写入与退出码不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C03）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本仓登记表**不**开启人工验收，也不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`。
- **版本号边界**：0.16.25 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos 与 markdown6）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
3. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.24`，本机全局版本，未发布到 npm）。候选为下一 patch `0.16.25`，执行 `npm view @miniidealab/openlogos@0.16.25 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录中写明。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs <候选版本>`（规划值 `0.16.25`），由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [<候选版本>]` 条目（规划值 `## [0.16.25]`），注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：
     - SMOKE 人工标记；
     - 登记表 `manual_acceptance`；
     - 冒烟阶段人工验收（待验收清单、`PENDING`、`openlogos accept`）；
     - next / status 驻留态 `awaiting-manual-acceptance`；
     - 账本 `kind=manual` 记录。
   - **Changed**：
     - 只有人工用例的项目，smoke 自动阶段视为空通过；
     - 通过后再记录人工结果会使通过过期，archive 以账本核对；
     - 晋级只认未过期的通过记录；
     - 生成指令新增「等待人工验收」硬红线。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S46-01 起、ST-S46-01 起，UT-S19-127 起、ST-S19-40 起，UT-S41-30 起、ST-S41-08，UT-S05-58 起，UT-S09-493 起，UT-S08-93 起；
  - S19 既有用例，尤其是：smoke 覆盖预检、平台跳过、环境证据、沙箱改判、写入顺序与失败恢复、全文回退读法；
  - S41 / S42 / S43 既有用例，尤其是：账本读取与坏行计数、审批与晋级（已验证集合与晋级候选改为只认未过期记录后的回归）；
  - S05 / S11 的 deploy-done 与 ready-to-smoke 派生，archive 链条校验，S09 guard 受限命令与登记表保护，S08 生成指令；
  - verify / smoke golden，asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于候选版本（规划值 `0.16.25`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件，与根 `spec/` 同名文件逐字节一致；
   - AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳，其中硬红线新增「等待人工验收」条目；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.25 冒烟阶段人工验收安装态 smoke（SMOKE-core-342 起）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓 `test` 未开启人工验收，因此本仓 smoke 不会停在 `PENDING`。本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「版本与回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（计划时为提交 `aa1d9fd` 的 0.16.24，不含本能力），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后，本机账本中由 0.16.25 写入的 `kind=manual` 行与 pending 行，会被 0.16.24 计入 `corrupt_lines` 并跳过，不影响既有判定。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：账本只新增记录类型与可选字段，不改写任何既有持久文件。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`；不改写其他仓库。RunLogos 侧的停机展示与逐条记录界面（RunLogos #34）不属于本方案。

### 追溯

- 需求：AC-SMOKE-MANUAL-01～AC-SMOKE-MANUAL-14；功能规格：§2.107；决策：C03。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.25 冒烟阶段人工验收安装态 smoke（SMOKE-core-342 起）」。

## OpenLogos 0.16.26 本机测试环境发布（verify-flaky-rerun）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **版本与回滚身份的取值规则**：下文的 `0.16.26`、`0.16.25`、提交 `76773c2` 都是**规划值**。候选版本 = 「部署前置与版本」第 3 条复核后实际选定的版本，升版命令、CHANGELOG 标题与 `--version` 断言都取它。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.25` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `76773c2`（0.16.25） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。部署前读到的 `test.current_ref`（计划时为 `76773c2830f8`，0.16.25）单独记作审计信息，不作为回退目标的依据。

### 部署目标与授权边界

把本提案的失败用例复跑与偶发判定（功能规格 §2.108）装进本机全局安装态。行为差异如下：

- `verify` 的预跑结果里有失败的 UT/ST、数量不超过上限（缺省 10）时，在同一沙箱内只把这些用例再跑一次。
- 复跑通过的用例记为偶发：从 `failed_cases` 移出，列入 `flaky_cases`；门禁通过时带警告 `flaky_cases_present`；验收报告新增「偶发用例」小节；验收历史记录 `flaky_ids`。
- 复跑仍失败、被跳过或没有新结果的用例维持失败。
- JSON 输出恒带 `rerun` 对象。
- `verify.rerun_failed.enabled: false` 可关闭；首跑没有失败用例的 verify，除新增 `rerun` 字段外，判定、写入与退出码不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.26 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos 与 markdown6）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
3. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.25`，本机全局版本，未发布到 npm）。候选为下一 patch `0.16.26`，执行 `npm view @miniidealab/openlogos@0.16.26 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录中写明。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs <候选版本>`（规划值 `0.16.26`），由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [<候选版本>]` 条目（规划值 `## [0.16.26]`），注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：
     - verify 失败用例复跑与偶发判定（`flaky_cases`、`rerun`、警告 `flaky_cases_present`）；
     - 配置 `verify.rerun_failed`；
     - 验收报告「偶发用例」小节；验收历史 `flaky_ids`。
   - **Changed**：
     - 首跑失败、同一沙箱内复跑通过的 UT/ST 不再使 verify FAIL（默认开启，可关闭）。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-180 起、ST-S13-44 起；
  - S13 既有用例，尤其是：预跑失败的门禁原因优先级（EX-9.1～EX-9.6）、两阶段结果合并与阶段间快照、同一 ID 按 timestamp 去重、账本一致性与未覆盖诊断、verify 自足（环境预检、跳过分类）、切片 checkpoint 与 final、按模块限定范围、沙箱（创建、复用、写入白名单）；
  - 验收历史的写入与读取、结果路径运行锁；
  - verify golden，asset-manifest 自洽用例。
- 本仓自己的 verify 默认开启复跑：升版后的本仓 verify 若出现偶发用例，在部署记录中逐条列出，不视为失败。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于候选版本（规划值 `0.16.26`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件，与根 `spec/` 同名文件逐字节一致；
   - AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳；本提案不改生成指令文案；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.26 verify 复跑安装态 smoke（SMOKE-core-347 起）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「版本与回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（计划时为提交 `76773c2` 的 0.16.25，不含本能力），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后，由 0.16.26 写入的验收历史记录中的 `flaky_ids` 字段被 0.16.25 忽略，记录照常可读。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：验收历史只新增可选字段，不改写任何既有持久文件。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`；不改写其他仓库。RunLogos 侧的偶发清单展示与测试入口改造（RunLogos #17）不属于本方案。

### 追溯

- 需求：AC-VERIFY-RERUN-01～AC-VERIFY-RERUN-12；功能规格：§2.108；决策：C02。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.26 verify 复跑安装态 smoke（SMOKE-core-347 起）」。

## OpenLogos 0.16.27 本机测试环境发布（layered-verification）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **版本与回滚身份的取值规则**：下文的 `0.16.27`、`0.16.26`、提交 `c3c7a9e` 都是**规划值**。候选版本 = 「部署前置与版本」第 3 条复核后实际选定的版本，升版命令、CHANGELOG 标题与 `--version` 断言都取它。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.26` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `c3c7a9e`（0.16.26） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。部署前读到的 `test.current_ref`（计划时为 `c3c7a9e3772f`，0.16.26）单独记作审计信息，不作为回退目标的依据。

### 部署目标与授权边界

把本提案的分层验收（功能规格 §2.109）装进本机全局安装态。行为差异如下：

- 测试用例文档可以用「主链路用例」小节标出主链路；`openlogos change` 的提案脚手架新增「受影响场景」段；`openlogos change-lint` 检查两者。
- `verify.layered.enabled: true` 的项目，`openlogos verify` 的提案级验收以「本提案用例 ∪ 受影响用例 ∪ 主链路用例」为验收集合；评估不可用或涉及共享改动时扩大范围；主链路小节写错、超过上限或主链路用例偶发时判 FAIL。
- 新增 `openlogos verify --release`（干净工作区上实际执行全量，结论与执行前固定的提交号绑定，写独立的发布级报告）与 `openlogos verify --release --check`（查询某个提交在当前平台上是否有有效的发布级结论）。
- JSON 输出恒带 `level`；验收历史记录 `level`、`platform`。
- 分层缺省关闭：未开启且不使用 `--release` 的项目，验收范围、门禁、报告与退出码不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C06）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.27 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos 与 markdown6）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
3. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.26`，本机全局版本，未发布到 npm）。候选为下一 patch `0.16.27`，执行 `npm view @miniidealab/openlogos@0.16.27 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录中写明。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs <候选版本>`（规划值 `0.16.27`），由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [<候选版本>]` 条目（规划值 `## [0.16.27]`），注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：
     - 测试用例文档的「主链路用例」小节；提案脚手架的「受影响场景」段及 change-lint 检查；
     - 配置 `verify.layered`（`enabled`、`main_path_max`、`shared_paths`）；分层开启时提案级验收跑三层合集，JSON 新增 `level`、`layers`，门禁原因 `main_path_invalid`、`main_path_over_limit`、`main_path_flaky`，警告 `layered_runner_not_narrowed`；
     - `openlogos verify --release` 与 `openlogos verify --release --check`；发布级报告 `logos/resources/verify/release/acceptance-report.md`；
     - 验收历史 `level`、`platform`，`history list --level / --commit`。
   - **Changed**：
     - 开启 `verify.layered.enabled` 的项目，提案级验收不再执行全量（缺省关闭）。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-217 起、ST-S13-48 起、UT-S09-504 起、UT-S35-231 起、UT-S32-118 起；
  - S13 既有用例，尤其是：门禁原因优先级、按模块限定范围（含未启用时的零回归基线）、切片 checkpoint 与 final、失败复跑与偶发判定、verify 自足（环境预检、跳过分类）、验收历史的写入与读取、结果路径运行锁、报告保留路径；
  - S09 的提案脚手架基线（只允许新增「受影响场景」段）、S35 的 change-lint 既有检查、S32 的切片验收范围；
  - verify golden，asset-manifest 自洽用例；提案脚手架、两个技能及其插件副本的同步用例。
- **本仓不开启分层**：本仓 `logos/logos.config.json` 不写 `verify.layered`，本仓的提案验收保持全量。在部署记录中写明这一点；本仓是否开启由用户另行决定。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于候选版本（规划值 `0.16.27`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件，与根 `spec/` 同名文件逐字节一致；
   - `logos/skills/` 下 change-writer、test-writer 的托管副本随根 `skills/` 更新；AGENTS.md / CLAUDE.md 的变化只来自托管内容与版本戳，本提案不改生成指令文案；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.27 分层验收安装态 smoke（SMOKE-core-352 起）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「版本与回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（计划时为提交 `c3c7a9e` 的 0.16.26，不含本能力），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后，由 0.16.27 写入的验收历史记录中的 `level`、`platform` 字段被 0.16.26 忽略，记录照常可读；0.16.26 不认识 `--release`，也不读取主链路小节、「受影响场景」段与 `verify.layered`，开启了分层的项目回退后提案验收恢复全量。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：验收历史只新增可选字段，不改写任何既有持久文件。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`、不在本仓开启分层；不改写其他仓库。RunLogos 的测试入口适配与 driver 按三层跑提案验收、Team 的执行机调度与发布门，不属于本方案。

### 追溯

- 需求：AC-VERIFY-TIER-01～AC-VERIFY-TIER-22；功能规格：§2.109；决策：C06。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.27 分层验收安装态 smoke（SMOKE-core-352 起）」。

## OpenLogos 0.16.28 本机测试环境发布（verify-scope-fields-and-slice-module）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **版本与回滚身份的取值规则**：下文的 `0.16.28`、`0.16.27`、提交 `42f75d2` 都是**规划值**。候选版本 = 「部署前置与版本」第 3 条复核后实际选定的版本，升版命令、CHANGELOG 标题与 `--version` 断言都取它。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.27` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `42f75d2`（0.16.27） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。部署前读到的 `test.current_ref`（计划时为 `42f75d2c8fe5`，0.16.27）是写提案时的观测值，单独记作审计信息，不作为回退目标的依据（proposal-r1 F4）。

### 部署目标与授权边界

把本提案的两项修正装进本机全局安装态。行为差异如下：

- `openlogos verify` 计算验收范围时，`logos/logos.config.json` 与 `logos/logos-project.yaml` 不再有任何差异就回落（按模块限定范围）或扩大（分层验收）到全量，改为比较顶层字段：只有与验收相关的字段或清单未列出的字段有变化、或无法判断时才回落，原因的 `detail` 写明文件与字段（功能规格 §2.96.3.1）。
- `openlogos slice plan` 读取测试变更集、校验并写出切片清单时使用提案登记的模块，不再写死 `core`；`--slug` 指向的不是活跃提案时以 `SLICE_PLAN_NO_ACTIVE_CHANGE` 拒绝（功能规格 §2.110）。
- 单模块且未开启分层的项目，以及提案登记在 `core` 的切片规划，输出与产物不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.28 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
3. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.27`，本机全局版本，未发布到 npm）。候选为下一 patch `0.16.28`，执行 `npm view @miniidealab/openlogos@0.16.28 version` 应返回 E404。若实施前已有其他提案升版，或 registry 已存在候选版本号，候选改为「当时版本与 registry 最高版本中较大者的下一 patch」，并在部署记录中写明。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs <候选版本>`（规划值 `0.16.28`），由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [<候选版本>]` 条目（规划值 `## [0.16.28]`），注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Changed**：
     - verify 的验收范围：`logos/logos.config.json` 与 `logos/logos-project.yaml` 按顶层字段判断是否回落或扩大到全量；只改 `resource_index`、`scenarios`、`driver` 等与验收无关的字段不再触发全量；`shared_config_changed` / `shared_path_changed` 的 `detail` 写明文件与字段。
     - `openlogos slice plan --slug <slug>` 指向的不是活跃提案时以 `SLICE_PLAN_NO_ACTIVE_CHANGE` 拒绝。
   - **Fixed**：
     - `openlogos slice plan` 把切片清单与测试变更集的模块写死为 `core`，导致非 core 模块的多切片提案被 verify 判 `test-slice-manifest-invalid`。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-275～293、ST-S13-52～54、UT-S32-126～134，以及修改后的 UT-S13-109、UT-S13-225、UT-S13-227；
  - S13 既有用例，尤其是：按模块限定范围（含未启用时的零回归基线与其余七种回落原因）、分层验收的扩大规则与三层集合、切片 checkpoint 与 final、发布级验收；
  - S32 既有用例：切片规划的原子落盘、恢复重跑与 checkbox 保留、验收范围冻结与重划、分层开启时的 checkpoint 基线部分；
  - verify golden、切片规划 golden，asset-manifest 自洽用例。
- **本仓不受范围变化影响**：本仓是单模块且未开启分层，两个范围机制都不启用；本仓提案登记在 `core`。在部署记录中写明这一点。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于候选版本（规划值 `0.16.28`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件（本次为 `cli-json-output.md`、`test-results.md`、`test-slice-manifest.md`），与根 `spec/` 同名文件逐字节一致；
   - 本提案不改技能与生成指令文案，AGENTS.md / CLAUDE.md 的变化只来自版本戳；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.28 验收范围字段判断与切片模块安装态 smoke（SMOKE-core-359～366）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「版本与回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（本次部署成功、期间无其他部署时为提交 `42f75d2` 的 0.16.27；期间另有成功部署时以读到的值为准），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后的影响：两个配置文件恢复「任何差异即全量」；非 core 模块提案的 `slice plan` 恢复写出 `module=core` 的清单。由 0.16.28 为非 core 提案写出的清单在 0.16.27 下读取仍然有效（读取侧一直以 guard 的模块比对）。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：不改任何持久文件的格式。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`、不在本仓开启分层或声明模块 `paths`；不改写其他仓库。

### 追溯

- 需求：AC-VERIFY-FIELD-01～AC-VERIFY-FIELD-10；功能规格：§2.96.3.1、§2.110；决策：C02。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.28 验收范围字段判断与切片模块安装态 smoke（SMOKE-core-359～366）」。

## OpenLogos 0.16.29 本机测试环境发布（fix-delta-touched-by-case-change）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.29`**：这是本提案批准的交付版本（需求 AC-VERIFY-TIER-26）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；部署过程中不得自行改用其他版本号。`0.16.29` 无法使用时按「部署前置与版本」第 3 条停下，不继续部署。
>
> **回滚身份的取值规则**：下文的 `0.16.28`、提交 `9a1e838` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.28` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `9a1e838`（0.16.28） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。部署前读到的 `test.current_ref`（计划时为 `9a1e83830212`，0.16.28）是写提案时的观测值，单独记作审计信息，不作为回退目标的依据。

### 部署目标与授权边界

把本提案的修正装进本机全局安装态。行为差异如下：

- 分层验收开启的项目上，`openlogos verify` 计算「提案 delta 触及的场景」时，对测试用例文档不再只看文件名：提案已合并且测试变更集有效时，逐份文档比较合并前与当前的用例定义，有新增、修改或删除才把对应场景计入受影响场景（功能规格 §2.109.5）。
- 只改「主链路用例」小节、覆盖说明、追溯表的测试用例文档 delta 不再把整个场景的用例并入提案级验收集合；新列入主链路小节的用例照常作为主链路用例执行。
- 场景文档的 delta、提案声明的场景、提案未合并、测试变更集无效、没有合并基线或无法逐份文档判断时，行为与 0.16.28 相同。
- 未开启分层的项目不受影响；JSON 字段、来源取值与原因代码不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.29 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
3. **版本事实复核**：读取 `cli/package.json` 当前版本（计划时为 `0.16.28`，本机全局版本，未发布到 npm）。目标版本为 `0.16.29`，执行 `npm view @miniidealab/openlogos@0.16.29 version` 应返回 E404。
   - 若 `cli/package.json` 当前版本不是 `0.16.28`（实施前已有其他提案升版），或 registry 已存在 `0.16.29`：**停止，不升版、不部署**，也不自行改取下一 patch。
   - 此时回到提案，由用户决定新的目标版本，并同步修订需求 AC-VERIFY-TIER-26、本节与安装态 smoke 用例中的版本号（已合并的规格经增量修正合并），重新获得批准后再继续。部署记录写明这次停顿与决定。
4. **升版**：在实现中执行 `node cli/scripts/bump-version.mjs 0.16.29`，由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.29]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Changed**：
     - 分层验收的「提案 delta 触及的场景」：测试用例文档按用例变化判断。已合并提案的测试用例文档 delta 没有新增、修改或删除任何用例时，对应场景不再计入受影响场景；判断逐份文档进行，从一份文档删除用例或把用例移到另一份文档时原场景照常计入。
     - 提案未合并、测试变更集无效、没有合并基线或无法逐份文档判断时，仍按文件名计入。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-294～UT-S13-308、ST-S13-55、ST-S13-56；
  - S32 既有的切片门禁用例 UT-S32-48、ST-S32-16（多切片提案在测试变更集无效时的暂停出口不变）；
  - S13 既有用例，尤其是分层验收的三层集合与受影响场景（UT-S13-221～UT-S13-224、UT-S13-235）、扩大规则、切片 checkpoint 与 final、发布级验收；
  - S09 / S35 中「受影响场景」段的结构检查用例（change-lint 的「场景是否存在」判断不变）；
  - S32 中分层开启时切片 checkpoint 的基线部分；
  - verify golden，asset-manifest 自洽用例。
- **本仓不受范围变化影响**：本仓未开启分层，本次修改的判断不会被执行到。在部署记录中写明这一点。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于 `0.16.29`，且等于回执的 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts`）；三者任一不是 `0.16.29` 即视为部署不符合本方案，按「失败处置与回滚」处理；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件（本次为 `test-results.md`、`change-management.md`），与根 `spec/` 同名文件逐字节一致；
   - 本提案修改了 change-writer 技能的「Step 4 补充：『受影响场景』段」：读回 `logos/skills/change-writer/SKILL.md` 及各宿主托管副本，与根 `skills/change-writer/SKILL.md` 一致；AGENTS.md / CLAUDE.md 的变化只来自版本戳；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.29 测试用例文档按用例变化判断触及安装态 smoke（SMOKE-core-367～374）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「版本与回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（本次部署成功、期间无其他部署时为提交 `9a1e838` 的 0.16.28；期间另有成功部署时以读到的值为准），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后的影响：测试用例文档的 delta 恢复「有文件即触及」，分层项目上只改主链路小节的提案验收集合恢复为含这些场景的全部用例。只是多跑，不会漏验；`SPEC_MERGED`、合并基线与验收历史的格式两个版本相同，不需要迁移。
- **装入的版本不是 `0.16.29`**（回执、源码候选版本或全局 `--version` 任一不符）：视为部署不符合本方案，不执行 smoke 的通过判定；按「成功部署后要回退」回到部署前的版本，查明原因后重新部署。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：不改任何持久文件的格式。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`、不在本仓开启分层；不改写其他仓库（RunLogos 的提案 `expand-main-path-cases` 由该仓自行重新验收）。

### 追溯

- 需求：AC-VERIFY-TIER-07（修改）、AC-VERIFY-TIER-23～AC-VERIFY-TIER-26；功能规格：§2.109.5、§2.109.15；决策：C01、C02。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.29 测试用例文档按用例变化判断触及安装态 smoke（SMOKE-core-367～374）」。

## OpenLogos 0.16.30 本机测试环境发布（verify-git-local-only）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.30`**：这是本提案批准的交付版本（需求 AC-VERIFY-LOCAL-09）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。版本检查分两个时点，见「部署前置与版本」。
>
> **回滚身份的取值规则**：下文的 `0.16.29`、提交 `a73e410` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.29` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `a73e410`（0.16.29） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。部署前读到的 `test.current_ref`（计划时为 `a73e410865f0`，0.16.29）是写提案时的观测值，单独记作审计信息，不作为回退目标的依据。

### 部署目标与授权边界

把本提案的修正装进本机全局安装态。行为差异如下：

- `openlogos verify`（提案级、发布级与发布查询）自己启动的 git 调用不连接远端、不向本地对象库写入、不弹出凭据提示，并且有时限（功能规格 §2.111）。
- 项目是部分克隆且本地缺少提案起点的提交或其中的文件内容时，verify 不再从远端取回，按既有规则回落或扩大到全量并写明原因；发布查询指定的提交本地不存在时照旧拒绝。
- 对象齐全的仓库，验收范围、原因、执行的用例与结论不变。JSON 字段与原因代码不变。
- `openlogos smoke` 及其他命令的 git 调用不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C03）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.30 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：
   - `cli/package.json` 的版本应为 `0.16.29`（本机全局版本，未发布到 npm）；
   - `npm view @miniidealab/openlogos@0.16.30 version` 应返回 E404。
   - 任一不符：**停止，不升版**，也不自行改取其他版本号。由用户决定新的目标版本，并同步修订需求 AC-VERIFY-LOCAL-09、本节与安装态 smoke 用例中的版本号（已合并的规格经增量修正合并），重新获得批准后再继续。
4. **升版**：检查通过后，在实现中执行 `node cli/scripts/bump-version.mjs 0.16.30`，由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.30]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Changed**：
     - `openlogos verify` 自己启动的 git 调用不连接远端、不取回对象、不弹出凭据提示，并有时限（没有既有时限的调用缺省 60 秒）。
     - 部分克隆且本地缺少提案起点的提交或其中的文件内容时，verify 不再从远端取回：缺起点提交判为起点不可达，缺文件内容判为差异计算失败，都回落或扩大到全量并在说明中写明；调用超过时限时按失败的那一次调用归类。原因代码与 JSON 字段不变。
   - **Fixed**：
     - 部分克隆的项目执行 verify 时会访问远端并向本地对象库写入对象，远端无响应时验收一直挂住。
6. **部署时的检查**：部署前 `cli/package.json` 的版本应已是 `0.16.30`。部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.30`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-309～UT-S13-322、ST-S13-57、ST-S13-58；
  - S13 既有用例，尤其是：按模块限定范围（含各种回落原因）、共享验收配置按字段判断、分层验收的扩大规则、测试用例文档按用例变化判断 delta 触及（UT-S13-305 的不取回断言）、发布级验收与发布查询（含 UT-S13-259 的提交归属）、验收历史；主链路偶发等门禁优先级（UT-S13-243）；
  - S19 中 smoke 历史记录相关的既有用例（smoke 的 git 调用不变）；
  - verify golden，asset-manifest 自洽用例。
- **本仓不受范围变化影响**：本仓是完整克隆，且未启用按模块限定范围、未开启分层；本次只是让本仓 verify 的 git 调用带上约束，结果不变。在部署记录中写明这一点。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于 `0.16.30`，且等于回执的 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件（本次为 `test-results.md`、`cli-json-output.md`），与根 `spec/` 同名文件逐字节一致；
   - 本提案不改技能与生成指令文案，AGENTS.md / CLAUDE.md 的变化只来自版本戳；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.30 验收期间 git 调用只读本地安装态 smoke（SMOKE-core-375～379）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **装入的版本不是 `0.16.30`**（回执、源码候选版本或全局 `--version` 任一不符）：视为部署不符合本方案，不执行 smoke 的通过判定；按「成功部署后要回退」回到部署前的版本，查明原因后重新部署。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（本次部署成功、期间无其他部署时为提交 `a73e410` 的 0.16.29；期间另有成功部署时以读到的值为准），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后的影响：verify 的 git 调用恢复为不带约束——部分克隆缺对象时重新会联网取回并按范围验收，没有时限。不涉及任何持久文件格式，不需要迁移。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：不改任何持久文件的格式。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`、不把本仓改成部分克隆；不改写其他仓库。

### 追溯

- 需求：AC-VERIFY-LOCAL-01～AC-VERIFY-LOCAL-09；功能规格：§2.111、§2.96.6；决策：C01～C03。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.30 验收期间 git 调用只读本地安装态 smoke（SMOKE-core-375～379）」。

## OpenLogos 0.16.31 本机测试环境发布（select-eligible-test-files）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、验收环境前置、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.31`**：这是本提案批准的交付版本（需求 AC-SELECT-TESTS-13）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。版本检查分两个时点，见「部署前置与版本」。
>
> **回滚身份的取值规则**：下文的 `0.16.30`、提交 `fd2b067` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.30` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `fd2b067`（0.16.30） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`fd2b067`，0.16.30）只是观测值，单独记作审计信息，不作为回退目标的依据。

### 部署目标与授权边界

把本提案新增的命令与模板装进本机全局安装态。行为差异如下：

- 新增只读命令 `openlogos select-tests`：按 verify 注入的用例清单找出测试文件（功能规格 §2.112）。其他项目的测试入口装上全局 CLI 之后才能调用它。
- `spec/test-results.md` 新增「按清单选文件的测试入口」模板；`skills/code-implementor/SKILL.md` 要求新生成的项目带上这个入口。两者经 `openlogos sync` 进入各项目的托管副本。
- `spec/test-results.md` 的 TypeScript 与 Python reporter 模板各改一处清空逻辑（经入口启动时只追加），Python 模板改为从测试函数本名提取编号。只影响此后按模板生成的 reporter。
- `openlogos verify` 的行为、JSON 字段与原因代码不变。本仓自己的测试入口与 reporter 不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C01）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.31 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **验收环境前置**：本提案在「验收标准」中声明了 `check:pytest-available`。
   - `[code]` 任务新增 `scripts/check-pytest-available.mjs`（只读：依次尝试 `python3`、`python`，执行 `<解释器> -m pytest --version`，退出码为 0 即通过），并把 `{ "name": "pytest-available", "command": "node scripts/check-pytest-available.mjs" }` 写入本仓 `logos/logos.config.json` 的 `verify.requirements.checks`，既有的 `linux-nondump-cc` 保留。
   - 写提案时本机未安装 pytest。verify 之前由用户在本机装好 pytest；安装方式由用户决定，实现与部署过程不代为安装。未装时 verify 判 `verify_env_not_ready`，不得以跳过用例或移除该检查的方式绕过。
   - 本仓 CI（`.github/workflows/ci.yml`、`publish.yml`）在执行 `npm test` 之前安装 Python 与 pytest，由 `[code]` 任务修改。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：
   - `cli/package.json` 的版本应为 `0.16.30`（本机全局版本，未发布到 npm）；
   - `npm view @miniidealab/openlogos@0.16.31 version` 应返回 E404。
   - 任一不符：**停止，不升版**，也不自行改取其他版本号。由用户决定新的目标版本，并同步修订需求 AC-SELECT-TESTS-13、本节与安装态 smoke 用例中的版本号（已合并的规格经增量修正合并），重新获得批准后再继续。
5. **升版**：检查通过后，在实现中执行 `node cli/scripts/bump-version.mjs 0.16.31`，由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.31]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：
     - `openlogos select-tests --include <glob> [--exclude <glob>] [--format json]`：读取 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，在 `sourceRoots.test` 下由 `--include` 限定的测试文件中，按用例编号的连字符写法与下划线写法找出要执行的文件。只读；拿不准时不收窄；清单为空数组时表示执行零条。
     - `spec/test-results.md` 新增「按清单选文件的测试入口」：vitest 的 Node 入口、配置函数与 runner，pytest 的入口与 `conftest.py` 收集阶段筛选。
   - **Changed**：
     - reporter 模板（TypeScript、Python）：环境中有 `OPENLOGOS_TEST_RESULTS_RESET=1` 时只追加、不清空结果文件，由测试入口在每次框架运行之前清空一次；此前按文件隔离执行多个测试文件时，后一个文件会抹掉前一个文件的结果。
     - Python reporter 模板：用例编号改为只从测试函数本名提取，文件名或类名里的编号不再被当作用例编号。
     - code-implementor 技能：创建共享 reporter 的同一批里生成按清单选文件的测试入口，并把 verify 的测试命令指向它；自检新增对应条目。
7. **部署时的检查**：部署前 `cli/package.json` 的版本应已是 `0.16.31`。部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.31`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-327～UT-S13-344、ST-S13-59～ST-S13-64，其中 ST-S13-61 真实执行 pytest；
  - S13 既有用例，尤其是：分层验收的收窄通道与 `layered_runner_not_narrowed` 警告、切片 checkpoint 的 `owned` 范围与 `result_outside_eligible_scope`、账本一致性（`unknown_test_result_id`、`manual_test_result_id`）、验收环境要求的对账与预检、本仓测试入口按清单选文件（UT-S13-323～326）；
  - S08（sync）既有用例：技能与规范的托管副本与根文件一致；
  - 命令注册、帮助文字与 i18n 的既有用例，verify golden，asset-manifest 自洽用例。
- **本仓的测试入口不变**：`cli/vitest.config.ts` 与 `cli/test/eligible-file-selection.ts` 不改，本仓 verify 的选文件结果不变。在部署记录中写明这一点。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于 `0.16.31`，且等于回执的 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）；
   - 全局 `openlogos select-tests --help` 可执行，列出 `--include`、`--exclude`、`--format`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件（本次为 `test-results.md`、`cli-json-output.md`），与根 `spec/` 同名文件逐字节一致；
   - 读回 `logos/skills/code-implementor/SKILL.md` 及各宿主的技能托管副本，与根 `skills/code-implementor/SKILL.md` 一致，含「第四步：生成按清单选文件的测试入口」；读回 `logos/spec/test-results.md` 中两份 reporter 模板，含 `OPENLOGOS_TEST_RESULTS_RESET` 的判断；
   - AGENTS.md / CLAUDE.md 的变化只来自版本戳；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；不入库的托管副本不强行加入；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.31 按清单选测试文件安装态 smoke（SMOKE-core-380～384）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。安装态 smoke 只使用 Node 的测试入口模板，不要求本机有 pytest。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **verify 因 `verify_env_not_ready` 失败（缺 pytest）**：由用户装好 pytest 后重新执行 verify；不移除检查，不改用例。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **装入的版本不是 `0.16.31`**（回执、源码候选版本或全局 `--version` 任一不符）：视为部署不符合本方案，不执行 smoke 的通过判定；按「成功部署后要回退」回到部署前的版本，查明原因后重新部署。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（本次部署成功、期间无其他部署时为提交 `fd2b067` 的 0.16.30；期间另有成功部署时以读到的值为准），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后的影响：全局 CLI 不再有 `select-tests` 命令。按模板写的测试入口调用它会得到非零退出，按模板规则执行原测试命令——验收照常进行，只是不收窄。不涉及任何持久文件格式，不需要迁移。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：命令只读，不改任何持久文件的格式。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`；不改写其他仓库，不替其他项目生成或改写测试入口。
- 不把本仓自己的测试入口换成 `select-tests`。
- 不代为安装 pytest。

### 追溯

- 需求：AC-SELECT-TESTS-01～AC-SELECT-TESTS-15；功能规格：§2.112；决策：C01。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.31 按清单选测试文件安装态 smoke（SMOKE-core-380～384）」。

## OpenLogos 0.16.32 本机测试环境发布（layered-status-enable）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.32`**：这是本提案批准的交付版本（需求 AC-LAYERED-CMD-18）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。版本检查分两个时点，见「部署前置与版本」。
>
> **回滚身份的取值规则**：下文的 `0.16.31`、提交 `fe0e4ad` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.31` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `fe0e4ad`（0.16.31） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`fe0e4ad`，0.16.31）只是观测值，单独记作审计信息，不作为回退目标的依据。

### 部署目标与授权边界

把本提案新增的命令与 guard 判定装进本机全局安装态。行为差异如下：

- 新增命令族 `openlogos layered`：`status`（只读）、`enable`、`disable`（只写 `logos/logos.config.json` 的 `verify.layered.enabled`）（功能规格 §2.113）。其他项目与 RunLogos 装上全局 CLI 之后才能调用。
- 分层开启且完成的提案级验收，在验收历史记录中多写一个可选的 `layers` 摘要。verify 的门禁结论、JSON 输出与验收报告不变。
- guard 把 `openlogos layered enable` / `disable` 识别为受限命令：Claude Code 与 Cursor 交宿主原生审批；qoder / workbuddy / zcode 适配层提前拒绝。各项目经 `openlogos sync` 更新托管的 guard 副本后生效。
- **其他已初始化项目的过渡**：本次部署只同步本仓。全局 CLI 装上 0.16.32 之后，其他项目里的 guard 仍是旧副本，不认识这两条命令。为此 `enable` / `disable` 在写入前确认所在项目的托管资产是当前 CLI 的版本，不是时以 `LAYERED_SYNC_REQUIRED` 拒绝并提示在该项目执行 `openlogos sync`（功能规格 §2.113.8A）；`layered status` 不受影响。部署不代替其他项目执行 sync。
- 生成指令「openlogos CLI 规则」一节末尾多一段分层验收开关的说明（initial、launched、mixed 三种视图都生成），经 `openlogos sync` 进入各项目的 AGENTS.md / CLAUDE.md。
- 本次部署**不改变本仓的开关取值**：本仓已于 2026-11-28 开启分层验收，部署与 sync 过程不执行 `openlogos layered enable` / `disable`。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.32 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **验收环境前置**：本提案不新增验收环境要求。本仓已声明的 `linux-nondump-cc`、`pytest-available` 保持不变，verify 照常预检。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：
   - `cli/package.json` 的版本应为 `0.16.31`（本机全局版本，未发布到 npm）；
   - `npm view @miniidealab/openlogos@0.16.32 version` 应返回 E404。
   - 任一不符：**停止，不升版**，也不自行改取其他版本号。由用户决定新的目标版本，并同步修订需求 AC-LAYERED-CMD-18、本节与安装态 smoke 用例中的版本号（已合并的规格经增量修正合并），重新获得批准后再继续。
5. **升版**：检查通过后，在实现中执行 `node cli/scripts/bump-version.mjs 0.16.32`，由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.32]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Added**：
     - `openlogos layered status [--format json]`：只读报告分层验收的生效配置（是否开启、主链路上限、`shared_paths` 清单与来源、非法字段）、主链路小节（条数、上限、结构问题）、上一次验收的测试入口是否收窄，以及就绪问题清单（阻塞项与提示）。
     - `openlogos layered enable` / `openlogos layered disable`：只把 `logos/logos.config.json` 的 `verify.layered.enabled` 写为 `true` / `false`，其他内容不变；已是目标值时不写文件。`enable` 在配置结构错误、主链路小节写错或超过上限时拒绝并列出问题。两条命令都要求所在项目已用当前 CLI 执行过 `openlogos sync`，否则拒绝并提示先同步。关闭后提案级验收恢复为项目原有的验收范围（配置了按模块限定范围的项目仍按模块执行）。
     - 验收历史记录的可选字段 `layers`（扩大级别、执行集合条数、集合内收到结果的用例数、集合外结果行数），由分层开启且完成的提案级验收写入。
   - **Changed**：
     - guard：`openlogos layered enable` / `disable` 成为受限命令。Claude Code 与 Cursor 由宿主对这一次调用弹出原生审批；qoder / workbuddy / zcode 适配层一律拒绝，由用户在终端执行。`openlogos layered status` 不受限。
     - 生成指令（AGENTS.md / CLAUDE.md）「openlogos CLI 规则」一节新增分层验收开关的说明，任何生命周期的项目都生成。
   - **升级提示**：升级到 0.16.32 后，每个项目在第一次使用 `openlogos layered enable` / `disable` 之前，先在该项目执行一次 `openlogos sync`。
7. **部署时的检查**：部署前 `cli/package.json` 的版本应已是 `0.16.32`。部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.32`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-345～UT-S13-369、ST-S13-65～ST-S13-74、UT-S09-507～UT-S09-517、UT-S08-97～UT-S08-100；
  - S13 既有用例，尤其是：分层验收的三层集合、扩大规则、`main_path_invalid` / `main_path_over_limit` 门禁、`layered_runner_not_narrowed` 警告；验收历史的记录构造、读取校验、`history list` / `history show`；`select-tests`（UT-S13-327～344、ST-S13-59～64）；
  - S09 既有的受限命令用例（`ignore`、`exempt`、`approve`、`--force-promote`、`accept`），以及 qoder / workbuddy / zcode 适配层的既有用例；
  - S19（smoke）既有用例中与验收历史相关的部分：smoke 记录不写 `layers`，读取照常通过；
  - S08（init / sync）既有用例：生成指令的既有条目、技能与规范的托管副本与根文件一致；
  - 命令注册、帮助文字与 i18n 的既有用例，verify golden，asset-manifest 自洽用例。
- **本仓验收历史的兼容**：升版后本仓既有的历史记录（都没有 `layers`）照常被 `openlogos history list` 读取，不产生损坏警告。在部署记录中写明。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于 `0.16.32`，且等于回执的 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）；
   - 全局 `openlogos layered --help` 可执行，列出 `status`、`enable`、`disable`；全局 `openlogos layered status --format json` 在本仓根目录可执行、退出码 0（只读）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件（本次为 `pretooluse-guard.md`、`cursor-plugin.md`、`cli-json-output.md`、`test-results.md`、`agents-md.md`），与根 `spec/` 同名文件逐字节一致；
   - 读回 AGENTS.md / CLAUDE.md：「openlogos CLI 规则」一节末尾含分层验收开关的说明（`openlogos layered enable` / `disable` / `status`），恰好出现一次；「保护范围配置」条目不变；其余变化只来自版本戳；
   - sync 之后在本仓根目录执行全局 `openlogos layered status --format json`，`managed_assets.ok` 为 `true`；sync 之前执行一次并记录 `managed_assets` 的取值（预期 `ok` 为 `false`），作为「存量项目需要先 sync」的现场佐证。两次都只执行只读的 `status`；
   - 读回本仓托管的 guard 副本（`.claude/openlogos/bin/guard-check` 等），含 `layered-enable` / `layered-disable` 的识别；不入库的托管副本不强行加入；
   - 读回 `logos/logos.config.json`：`verify.layered.enabled` 与部署前相同，sync 没有改动配置；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.32 分层验收开启与自检安装态 smoke（SMOKE-core-385～392）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。安装态 smoke 只在一次性项目中执行开关命令，不改本仓的配置。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **装入的版本不是 `0.16.32`**（回执、源码候选版本或全局 `--version` 任一不符）：视为部署不符合本方案，不执行 smoke 的通过判定；按「成功部署后要回退」回到部署前的版本，查明原因后重新部署。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（本次部署成功、期间无其他部署时为提交 `fe0e4ad` 的 0.16.31；期间另有成功部署时以读到的值为准），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后的影响：
    - 全局 CLI 不再有 `layered` 命令；已经写入的 `verify.layered.enabled` 照常生效，开关仍可按旧办法（立案或用户手改）修改。
    - 0.16.32 期间写入的历史记录带 `layers` 字段，0.16.31 读取时忽略它、照常读取记录；不需要迁移或清理。
    - 各项目已经 sync 的 guard 副本仍把这两条命令当作受限命令，对不存在的命令无影响；回退后重新 sync 即恢复旧副本。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移：只新增一个可选的历史字段，旧记录不改写。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`；不改写其他仓库，不替其他项目开启或关闭分层验收。
- 不在本仓执行 `openlogos layered enable` / `disable`。
- 不提供 RunLogos 的入口，不更新官网文档页。

### 追溯

- 需求：AC-LAYERED-CMD-01～AC-LAYERED-CMD-19；功能规格：§2.113；决策：C01、C02、C03。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.32 分层验收开启与自检安装态 smoke（SMOKE-core-385～392）」。

## OpenLogos 0.16.33 本机测试环境发布（shared-path-declared-coverage）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.33`**：这是本提案批准的交付版本（需求 AC-SHARED-COV-18）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。版本检查分两个时点，见「部署前置与版本」。
>
> **回滚身份的取值规则**：下文的 `0.16.32`、提交 `5d84d44` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.32` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256`，即脚本打包的部署前全局安装态 | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref`（`spec/environments.md` §7.1、§11.6） | 本次部署成功、期间无其他部署时，为提交 `5d84d44`（0.16.32） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`5d84d44`，0.16.32）只是观测值，单独记作审计信息，不作为回退目标的依据。

### 部署目标与授权边界

把本提案对分层验收的修订装进本机全局安装态。行为差异如下（功能规格 §2.114）：

- **默认行为改变**：分层开启的项目上，提案改动命中 `verify.layered.shared_paths`、或改动验收配置（`logos/logos.config.json`、`logos/logos-project.yaml`）的相关字段，不再使提案级验收扩大到全量；没有覆盖声明的改动只给出警告 `layered_shared_change_unverified`，并写入验收报告。
- `shared_paths` 的条目可以带覆盖声明（`{ path, covered_by }`）；命中时并入声明的场景。条目逐项校验，写错的条目不影响其他条目。
- 提案声明为无法评估等、扩大到按模块时，不再因验收配置变化或命中共享路径的文件回落到全量。
- `openlogos layered enable` 不再给出「下一次验收会扩大到全量」的提示；`openlogos layered disable` 只在项目已启用按模块限定范围、且配置与提案起点有差异时给出。`openlogos layered status` 显示各共享路径的覆盖声明。
- `openlogos change` 脚手架中 `shared_change` 的注释、change-writer Skill 的填报规则改为「写 `true` 表示作者要求全量」。经 `openlogos sync` 进入各项目的 `logos/skills/`。
- **本仓受到的影响**：本仓已开启分层验收，`shared_paths` 使用缺省清单、没有覆盖声明。部署 0.16.33 之后，本仓提案改动 `cli/package.json`、`cli/package-lock.json`、`logos/logos.config.json` 的相关字段等，不再扩大到全量，只由本提案用例、受影响场景与主链路把关，并给出警告。**本次部署不改本仓配置**，不为本仓填写覆盖声明（另行提案）。
- 全量由发布级验收（`openlogos verify --release`）承担；本方案不设置调度，也不把发布级结论设为部署前置。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.33 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`，不改写其他仓库（包括 runlogos）。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过（通用方案第三节）。
2. **验收环境前置**：本提案不新增验收环境要求。本仓已声明的 `linux-nondump-cc`、`pytest-available` 保持不变，verify 照常预检。
3. **本提案自身的验收范围**：本提案的实现会升版并改动 `cli/package.json`、`cli/package-lock.json`（命中缺省共享路径）。验收本提案时全局 CLI 仍是 0.16.32，按旧规则扩大到全量；这是预期行为，不需要为此调整声明。
4. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署。
   - `.claude/` 与 `logos/resources/verify/` 下的已跟踪文件，以 `git add -u -- <path>` 暂存；
   - 本提案期间产生的验收历史，以 `git add -f -- logos/resources/verify/history/` 暂存（不改 `.gitignore`）。
5. **升版之前的检查**（在实现阶段、执行升版命令之前做）：
   - `cli/package.json` 的版本应为 `0.16.32`（本机全局版本，未发布到 npm）；
   - `npm view @miniidealab/openlogos@0.16.33 version` 应返回 E404。
   - 任一不符：**停止，不升版**，也不自行改取其他版本号。由用户决定新的目标版本，并同步修订需求 AC-SHARED-COV-18、本节与安装态 smoke 用例中的版本号（已合并的规格经增量修正合并），重新获得批准后再继续。
6. **升版**：检查通过后，在实现中执行 `node cli/scripts/bump-version.mjs 0.16.33`，由脚本一次更新全部版本载体与候选 / 回滚常量，并重算 `cli/asset-manifest.json`；**禁止手改**常量与 manifest。
7. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.33]` 条目，注明「本机全局发布（未发布到 npm）」，不改既有条目：
   - **Changed**（行为变化，列在最前）：
     - 分层验收：提案改动命中 `verify.layered.shared_paths`、或改动 `logos/logos.config.json` / `logos/logos-project.yaml` 的相关字段，**不再扩大到全量**。没有覆盖声明的改动给出警告 `layered_shared_change_unverified`，并写入验收报告「共享路径改动」。扩大原因 `shared_path_changed` 不再产生。
     - 分层验收：声明为缺失、非法、无法评估或引用了不存在的场景而扩大到按模块时，验收配置变化与命中共享路径的文件不再使其回落到全量。
     - `verify.layered.shared_paths` 改为逐项校验：写错的条目单独处理并在 `layered_config_invalid` 中指出位置，不再使整张清单回到缺省值。
     - 提案「受影响场景」段的 `shared_change`：含义改为「作者要求本次提案级验收执行全部用例」；依赖与构建、运行、测试配置的改动不必因此写 `true`。脚手架注释与 change-writer 的填报规则同步修订。
     - `openlogos layered enable` 不再给出 `active_change_next_verify_full`；`openlogos layered disable` 只在项目已启用按模块限定范围、且关闭后的验收配置与提案起点有差异时给出。
   - **Added**：
     - `verify.layered.shared_paths` 的条目可以写成 `{ "path": "<glob>", "covered_by": ["S13", …] }`，为共享路径声明覆盖它的场景；提案改动该路径时，这些场景的自动化用例并入提案级验收。
     - verify JSON：`layers.shared_paths`（`covered` / `uncovered` / `unusable_declarations`）、`layers.expansion.modules`、受影响场景来源 `shared_path`；警告 `layered_shared_change_unverified`、`layered_coverage_declaration_unusable`。
     - `openlogos layered status` 的 `config.shared_path_coverage`。
   - **升级提示**：
     - 已开启分层验收的项目升级后不改配置也会受影响：改动依赖清单、锁文件与验收配置不再触发全量。建议按日执行 `openlogos verify --release`，并在发布前用 `openlogos verify --release --check --commit <sha>` 确认。
     - 对象形态的 `shared_paths` 条目要求参与该项目验收的 CLI 均不低于 0.16.33；回滚 CLI 之前先把对象条目改回字符串形态。
     - 升级后在各项目执行一次 `openlogos sync`，更新 change-writer Skill 的填报规则。
8. **部署时的检查**：部署前 `cli/package.json` 的版本应已是 `0.16.33`。部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.33`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试（通用方案第八节）。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-370～UT-S13-394、ST-S13-75～ST-S13-80，以及随本提案修改的 UT-S13-225、227、289、290、291、292、347、365 与 ST-S13-54、68、69、71、74；
  - S13 既有用例，尤其是：分层验收的三层集合、第 2 级按模块、主链路门禁、`layered_runner_not_narrowed` 警告、失败复跑；按模块限定范围与共享验收配置按字段判断中**未开启分层**一侧的全部用例（行为不变）；验收期间的 git 调用只读本地；`select-tests`；`openlogos layered` 的其余用例；
  - S32（切片 checkpoint）既有用例：`baseline` / `owned` 范围、扩大时 checkpoint 随之扩大（UT-S32-121 用声明要求全量，不受影响）；
  - S09、S35 既有用例：脚手架生成「受影响场景」段（UT-S09-504、505）、change-lint 对该段的检查（布尔合法性等判定不变）；
  - S08（init / sync）既有用例：技能与规范的托管副本与根文件一致；
  - verify golden、`spec/schema/verify.schema.json` 的校验用例、asset-manifest 自洽用例。
- **本仓验收历史的兼容**：升版后本仓既有的历史记录（含扩大原因为共享路径改动的记录）照常被 `openlogos history list` 读取，不产生损坏警告。在部署记录中写明。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值；指令文字基线若因 Skill 或脚手架文字变化而变化，按既有办法重新生成并说明。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`（提案通道），按通用方案第七节第 1、2 条读回回执与账本：
   - 全局 `--version` 等于 `0.16.33`，且等于回执的 `candidate_version` 与源码候选版本（`cli/src/lib/local-release-candidate.ts`）；
   - 入口 realpath 等于回执 `entry_realpath`，全局 `dist/index.js` 的 SHA-256 等于 `candidate_entry_sha256`；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，从回执读取并记录 `previous_version` 与 `previous_entry_sha256`；
   - 部署前读取 `openlogos env show test --format json` 的 `data.current_ref`，记作审计信息；部署成功后再读一次，记录 `data.current_ref`（应为本次部署的提交）与 `data.previous_ref`（显式回退目标）；
   - 全局 `openlogos layered status --format json` 在本仓根目录可执行、退出码 0（只读），输出含 `config.shared_path_coverage`（本仓为空数组）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。
   - 读回 `logos/spec/` 下受托管的规范文件（本次为 `test-results.md`、`cli-json-output.md`、`change-management.md`），与根 `spec/` 同名文件逐字节一致；
   - 读回 `logos/skills/change-writer/SKILL.md`：`shared_change` 的填报规则为新口径，与 `skills/change-writer/SKILL.md` 一致；
   - 读回 `logos/logos.config.json`：`verify.layered` 与部署前相同，sync 没有改动配置；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；不入库的托管副本不强行加入；
   - 若 sync 改动了 `.claude/settings.json`，按前几版部署记录同样还原并记录。
3. **补部署报告**：部署后追加人写的「部署报告」小节（版本、deploy_id、ref、制品哈希、sync 读回结果、本仓行为变化的说明）并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖两组用例：
   - 本次行为用例：「OpenLogos 0.16.33 共享路径覆盖声明安装态 smoke（SMOKE-core-393～399）」；
   - 通用安装态用例：「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

   本仓产生的 smoke 历史随部署记录提交时以 `git add -f` 纳入。安装态 smoke 只在一次性项目中执行，不改本仓的配置。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源。本次差异如下：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败（部署未成功）**：脚本自动回装回滚制品，按本次回执复核：全局 `--version` 等于回执 `previous_version`，入口 SHA-256 等于回执 `previous_entry_sha256`。账本记 `result=failed`，流程不推进。
- **装入的版本不是 `0.16.33`**（回执、源码候选版本或全局 `--version` 任一不符）：视为部署不符合本方案，不执行 smoke 的通过判定；按「成功部署后要回退」回到部署前的版本，查明原因后重新部署。
- **成功部署后要回退**：
  - 先读取 `openlogos env show test --format json` 的 `data.previous_ref`，核对它就是要回到的版本（本次部署成功、期间无其他部署时为提交 `5d84d44` 的 0.16.32；期间另有成功部署时以读到的值为准），再执行 `openlogos deploy --env test --rollback`。
  - 视图值为 null 时，命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
  - 回退后的影响：
    - 提案级验收恢复 0.16.32 的规则：命中共享路径或验收配置相关变化即扩大到全量。
    - **已经写了对象形态条目的项目**：0.16.32 读到对象条目会丢弃整张自定义清单、回到缺省清单。回退之前先把这些项目的对象条目改回字符串形态。本仓没有对象条目，不受影响。
    - 0.16.33 期间写入的验收记录与输出只多出可选内容，0.16.32 照常读取；不需要迁移或清理。
    - 各项目已经 sync 的 change-writer Skill 仍是新填报口径：按它写 `shared_change: false` 的依赖升级，在 0.16.32 下仍会因命中共享路径而全量，只会多跑；回退后重新 sync 即恢复旧文字。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后以 `openlogos deploy --env test` 部署修复提交并重跑 smoke。不得手工回装旧包。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、不改本仓 `logos/environments.yaml`、不改本仓 `logos/logos.config.json`（不为本仓填写覆盖声明，不改开关）；不改写其他仓库。
- 不设置发布级验收的调度，不把发布级结论设为环境晋级或部署的前置条件。
- 不提供 RunLogos 的入口，不更新官网文档页。

### 追溯

- 需求：AC-SHARED-COV-01～AC-SHARED-COV-18；功能规格：§2.114；决策：C01、C02、C03、C04。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.33 共享路径覆盖声明安装态 smoke（SMOKE-core-393～399）」。

## OpenLogos 0.16.34 本机测试环境发布（guard-runtime-state-exempt）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.34`**：这是本提案批准的交付版本（需求 AC-GUARD-RT-08）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.33`、提交 `a8b1047` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.33` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次部署成功、期间无其他部署时，为提交 `a8b1047`（0.16.33） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`a8b1047`，0.16.33）只是观测值。

### 部署目标与授权边界

把 guard 事后检查对 OpenLogos 运行时目录的筛选装进本机全局安装态（功能规格 §2.115）：

- 事后检查不再把 `logos/.runtime/` 下普通文件的变化报告为越界写入，也不给 `restore` 建议；该目录下的保护范围来源与 git 元数据照常报告；升级前已排队的此类项不再送达。
- 受保护判定、事前判定、目录归属判定、反馈格式与退出码都不变。
- 引擎随全局 CLI 分发；**各项目经 `openlogos sync` 更新托管的引擎副本（`.claude/openlogos/bin/guard-post-check.cjs` 等）后才生效**。本次部署只同步本仓。
- 本仓 `.gitignore` 以 `/logos/*` 整体忽略 `logos/` 下的未跟踪内容，本仓原本就不受此缺陷影响；部署后本仓行为不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。本提案不改登记表。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval`，未开启人工验收。
- **版本号边界**：0.16.34 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求；本仓已声明的 `linux-nondump-cc`、`pytest-available` 不变。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署；`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.33`；`npm view @miniidealab/openlogos@0.16.34 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-GUARD-RT-08、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.34`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.34]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：guard 事后检查不再把 OpenLogos 运行时目录 `logos/.runtime/`（archive-watch 在 Windows 上的协议目录）下的写入报告为越界、也不再给会破坏 watcher 的 `restore` 建议；升级前已排队的此类项不再送达。该目录下的 git 排除规则文件照常受检。
   - **升级提示**：升级后在各项目执行一次 `openlogos sync`，更新托管的 guard 引擎副本。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.34`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：本提案的 UT-S09-518～UT-S09-528、ST-S09-221～ST-S09-222；S09 既有的 guard 用例，尤其是版本控制内容保护与事后检查（执行记录、补查、送达、恢复合同、独立调用豁免、并发与溢出）、按模块生命周期判定、Cursor 分层能力；托管副本与源文件一致的用例；asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`，按通用方案第七节读回回执与账本：全局 `--version` 等于 `0.16.34` 且等于回执 `candidate_version` 与源码候选版本；入口 realpath 与 SHA-256 等于回执；记录候选 tarball 与回滚制品的路径与 SHA-256、回执的 `previous_version` 与 `previous_entry_sha256`；部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。读回 `logos/spec/pretooluse-guard.md` 等受托管的规范与根 `spec/` 同名文件逐字节一致；读回 `.claude/openlogos/bin/guard-post-check.cjs` 与 `plugin/bin/guard-post-check.cjs` 逐字节一致；受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖：本次行为用例「OpenLogos 0.16.34 guard 事后检查排除运行时目录安装态 smoke（SMOKE-core-400～403）」与通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.34`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退后已 sync 的项目仍持有新引擎副本，重新 sync 即恢复旧副本；状态文件格式不变，不需要清理。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后重新部署并重跑 smoke。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网。
- 不改 `.gitignore`、托管 `.gitignore` 区块与本仓 `logos/environments.yaml`；不改写其他仓库。

### 追溯

- 需求：AC-GUARD-RT-01～AC-GUARD-RT-08；功能规格：§2.115；决策：C01、C02。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.34 guard 事后检查排除运行时目录安装态 smoke（SMOKE-core-400～403）」。

## OpenLogos 0.16.35 本机测试环境发布（release-gate-and-shared-coverage）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与本仓发布声明的应用、安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.35`**：这是本提案批准的交付版本（需求 AC-REL-GATE-11）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.34`、提交 `85b9494` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.34` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次部署成功、期间无其他部署时，为提交 `85b9494`（0.16.34） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`85b9494`，0.16.34）只是观测值。

### 部署目标与授权边界

把部署前要求发布级验收通过的门禁装进本机全局安装态（功能规格 §2.116）：

- 登记表新增门禁字段 `require_release_pass`；写为 `true` 的环境，`openlogos deploy` 在部署前要求请求提交在本机平台上有发布级验收 PASS，否则以 `DEPLOY_RELEASE_UNVERIFIED` 零执行停下。
- `openlogos verify --release` 向测试命令注入 `OPENLOGOS_VERIFY_LEVEL=release`。
- 未写该字段的项目行为逐字不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C04）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.35 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署或 `git push`；本仓 prod 的新发布流程见下节，本提案不执行 prod 发布。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求；本仓已声明的 `linux-nondump-cc`、`pytest-available` 不变。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署；`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.34`；`npm view @miniidealab/openlogos@0.16.35 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-REL-GATE-11、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.35`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.35]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：登记表门禁字段 `require_release_pass`，部署前要求请求提交有发布级验收 PASS（`DEPLOY_RELEASE_UNVERIFIED`）；`openlogos verify --release` 向测试命令注入 `OPENLOGOS_VERIFY_LEVEL=release`。
   - **升级提示**：未写该字段的项目不受影响；要启用时，确认实际执行部署的 CLI 不低于 0.16.35（`openlogos env show <id> --format json` 输出 `require_release_pass`）。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.35`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：本提案的 UT-S43-15～UT-S43-27、ST-S43-05～ST-S43-07、UT-S13-395～UT-S13-398；S43、S42、S41 既有的环境门禁、部署执行与登记表用例；S13 既有的发布级验收用例（`verify --release`、`--check`）；S09 中已配置门禁的登记表保护用例；asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`，按通用方案第七节读回回执与账本：全局 `--version` 等于 `0.16.35` 且等于回执 `candidate_version` 与源码候选版本；入口 realpath 与 SHA-256 等于回执；记录候选 tarball 与回滚制品的路径与 SHA-256、回执的 `previous_version` 与 `previous_entry_sha256`；部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。读回 `logos/spec/environments.md` 等受托管的规范与根 `spec/` 同名文件逐字节一致；受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **应用本仓发布声明**：执行 `node scripts/release-gate.mjs apply` 与 `node scripts/release-gate.mjs preflight`；读回 `openlogos env show prod --format json` 含 `require_release_pass: true`、`deploy.mode` 为 `agent`，`openlogos layered status --format json` 的 `shared_paths` 为空清单。此后本仓 `deploy-done --env prod` 将被拒绝，prod 发布改按下节执行。
4. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
5. 经授权执行 `openlogos smoke --env test`，覆盖：本次行为用例「OpenLogos 0.16.35 部署前要求发布级验收通过安装态 smoke」与通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.35`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.34 后本仓登记表中的 `require_release_pass` 只得 `ENV_UNKNOWN_FIELD` 警告、不生效，prod 发布前 `release-gate.mjs preflight` 会失败，须先重新部署 0.16.35 再发布。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后重新部署并重跑 smoke。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；本机 `logos/environments.yaml` 与 `logos/logos.config.json` 只经 `release-gate.mjs apply` 按入库声明修改。

### 追溯

- 需求：AC-REL-GATE-01～AC-REL-GATE-11；功能规格：§2.116；决策：C01、C02、C04、C05。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.35 部署前要求发布级验收通过安装态 smoke」。

## 本仓 prod 发布（release-gate-and-shared-coverage）

> 本节是本仓登记表 prod 条目 `deploy.plan_section` 所指的部署方案，适用于 0.16.35 及之后本仓的每一次 prod 发布（npm 公开发布、GitHub Release 与官网）。来源变更：release-gate-and-shared-coverage（决策 C02，功能规格 §2.116.8）。各版本的公开发布方案在本节的步骤之内写本次差异，不再重复本节。

### 配置来源

- 本仓 `logos/` 不入库。prod 门禁与共享路径清单写在入库的 `scripts/repo-release-policy.json`：prod 的 `deploy`（`mode: agent`，`plan_section` 为本节标题）、`require_release_pass: true`、发布平台 `release_platform`（本机为 `darwin-arm64`）、`verify.layered.shared_paths: []`。
- `node scripts/release-gate.mjs apply` 把声明应用到本机 `logos/environments.yaml` 与 `logos/logos.config.json`：先核对两个文件，两者都可应用时才写入，任一冲突则两个文件都不改写；缺失则补齐；已有冲突值时报错退出；从不删除或削弱门禁。修改声明本身须经提案。
- **一次性迁移**：声明中记录本仓旧清单（0.16.34 及之前本机 `verify.layered.shared_paths` 的 11 项：根 `package-lock.json`，`website/**` 与 `examples/**` 下的 `package.json`、`package-lock.json`、`pnpm-lock.yaml`、`Cargo.toml`、`Cargo.lock`）。本机清单与它逐项完全相同时，`apply` 把它替换为空清单；其他自定义清单按冲突报错。

### 发布步骤

1. **发布准备**：确认发布环境。下列两种之一成立才继续（release-0-16-52 决策 C12）：
   - 没有活跃提案（`logos/.openlogos-guard` 不存在）；
   - 唯一活跃提案就是本次发布提案，且处于 ready-to-deploy。

   执行 `node scripts/release-gate.mjs apply` 与 `node scripts/release-gate.mjs preflight`；preflight 失败（全局 CLI 不能识别 `require_release_pass`）时先升级 CLI，不继续。
2. **版本文件**：按 `RELEASING.md` 更新版本号、CHANGELOG 并提交；取得完整 SHA（`git rev-parse HEAD`），之后不再改动工作区。
3. **发布级验收**：在该 SHA、工作区干净时执行 `openlogos verify --release`，须 Gate PASS。`pretest` 据 `OPENLOGOS_VERIFY_LEVEL=release` 先按锁文件 `npm ci`。半自动下执行前须经用户授权。
4. **过门**：按第 1 步的情形选择通道（C12）。
   - 没有活跃提案：执行 `openlogos deploy --env prod --channel version --ref <SHA>`（版本通道）。
   - 在发布提案内：HEAD 即该 SHA 时执行 `openlogos deploy --env prod`，缺省即提案通道；未决记录的 `slug` 为该提案。

   `DEPLOY_RELEASE_UNVERIFIED` 时回到第 3 步，不得改配置、换版本或改用 `deploy-done`。通过后得到 `awaiting-agent` 与 `deploy_id`，核对未决记录的 `ref_requested` 等于该 SHA；提案通道还须核对 `channel=proposal`，且 `slug` 等于 guard 的 `activeChange`。
5. **打 tag**：执行 `node scripts/release-gate.mjs tag --commit <SHA> --tag vX.Y.Z`，在同一 SHA 上创建注释 tag，说明中嵌入该 SHA 的发布级运行记录。该命令受理版本通道的未决记录，以及 `slug` 与 guard 活跃提案一致的提案通道未决记录；两者都核对 `mode=agent`、`ref_requested` 与发布级 PASS。
6. **推送 tag**（人类确认点）：`git push origin vX.Y.Z`。`publish.yml` 依次执行 `npm ci`、`npm test`、构建、版本核对，再执行 `release-gate.mjs check-tag`；不合格时失败，不执行 `npm publish` 及之后的 GitHub Release 与官网发布。
7. **记账**：全部发布任务（npm 发布、Windows 双源就绪检查、GitHub Release 与官网分发）成功后，执行 `openlogos deploy --env prod --complete <deploy_id> --result done`。提案通道下 agent 方式要求部署报告已存在，CLI 同时为发布提案写 `DEPLOY_DONE`，随后在提案上下文中执行 `openlogos smoke --env prod`。CI 失败时先按 npm 的实际发布结果判定本次版本 V 的现场状态，再按「失败处置」的对应分支处理；只有确认 V 未发布时才以 `--result failed` 结束本次部署。
8. **只改官网的发布**：同样先完成第 1～3 步（对该 SHA 取得发布级 PASS），再以版本通道 `openlogos deploy --env prod --channel version --ref <SHA>` 过门并记下 `deploy_id`；第 4 步的提案通道只用于完整发布流程（npm、Release 与官网一起发布），只改官网时不使用（delta-r1 F4）；执行 `node scripts/release-gate.mjs deploy-website --commit <SHA>`（`website` 的 `npm run deploy` 调用同一命令）：核对该 SHA 的发布级 PASS，在该 SHA 的隔离检出中安装依赖、构建并上传，未提交的修改不会进入产物。上传结束后按实际结果执行 `openlogos deploy --env prod --complete <deploy_id> --result done` 或 `--result failed`，关闭 prod 的未决记录。

### 失败处置

- 发布级验收失败：修复后重新提交、重新取得 SHA，从第 3 步重来；不复用旧 SHA 的 PASS。
- CI 失败，按 npm 的实际发布结果分三种（delta-r2 F4）：
  - **确认 V 未发布**（`check-tag`、`npm ci`、`npm test`、构建、版本校验或 `npm publish` 之前任一步失败，且 registry 中没有 V）：以 `--result failed` 结束本次部署；保留原 tag 与失败记录，不删除、不复用；按新 patch 版本从第 2 步重新开始（版本文件提交 → 发布级验收 → 过门取得新的 `deploy_id` → 新 tag）。
  - **确认 V 已发布、只是下游失败**（npm 已发布 V，Windows 双源就绪检查、GitHub Release 或官网分发失败）：不结束本次部署，未决记录保持占用 prod；保留原 tag、SHA 与冻结制品，按「公开 tag 发布的 Windows 公网升级就绪门」的「制品交接和恢复」重试同一次工作流中失败的任务（Windows 验证与未完成的分发，复用已发布的版本与同源制品，不重新执行 `npm publish`）；全部成功后以同一 `deploy_id` 执行 `--complete --result done`。重试仍无法完成时，未决记录保持占用，由人决定后续处置，不以新 patch 代替 V 的分发。
  - **发布结果未知**：不结束本次部署、不开新 patch，按既有 registry 与来源证明核验流程确认 V 的状态后，归入上面两种之一。
- 官网上传失败：已按第 8 步以 `--result failed` 关闭未决记录；修复后从第 2 步重新开始。
- 放弃本次发布（过门后、推送 tag 或上传之前）：`openlogos deploy --env prod --abandon <deploy_id>`。

### 明确不做

- 不在 CI 中执行发布级验收、不做定时调度、不做跨平台结论互认。
- tag 说明中的运行记录用于发现漏跑或跳过发布级验收的发布，不防有意伪造。

## OpenLogos 0.16.36 本机测试环境发布（verify-precheck-not-loop-iter）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.36`**：这是本提案批准的交付版本（需求 AC-LOOP-PRECHECK-10）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.35`、提交 `1e3ff752` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.35` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次部署成功、期间无其他部署时，为提交 `1e3ff752`（0.16.35） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`1e3ff752`，0.16.35）只是观测值。

### 部署目标与授权边界

把「环境与分层问题不计入修复迭代」装进本机全局安装态（功能规格 §2.117）：

- 活跃提案的 verify 以四种环境与分层原因判 Gate FAIL 时不追加 `LOOP_ITERS`。
- 活跃提案的 `loop_state` 收敛与升级分开判定；切片 final 路径的正式结果取自验收历史。
- 免计次运行的验收历史记录带 `formal_final_before`。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.36 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求；本仓已声明的验收要求不变。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署；`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.35`；`npm view @miniidealab/openlogos@0.16.36 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-LOOP-PRECHECK-10、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.36`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.36]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：环境预检拒绝（`verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid`）与用例分层错误（`case_tier_mismatch`）不再计入活跃提案的修复迭代；补好环境后不会直接撞上 `loop-exhausted`，也不会被此前的 PASS 判为已收敛。
   - **Added**：验收历史记录的可选字段 `formal_final_before`。
   - **升级提示**：账本格式不变、不回溯清理此前已误计的行；initial 项目不受影响。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.36`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S27-41～UT-S27-61、ST-S27-14～ST-S27-16；
  - S27 既有的 loop 计次、收敛、升级与切片 repair budget 用例（UT-S27-01～UT-S27-40、ST-S27-01～ST-S27-13）；
  - S13 既有的环境预检、用例分层与验收历史用例；
  - S31 切片 checkpoint / final 用例；
  - asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.36`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。读回 `logos/spec/flow-spec.md`、`logos/spec/test-slice-manifest.md`、`logos/spec/cli-json-output.md` 等受托管的规范，应与根 `spec/` 同名文件逐字节一致；受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.36 环境与分层问题不计入修复迭代安装态 smoke」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.36`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.35 后计次恢复引入前的口径；0.16.36 期间写入的 `formal_final_before` 被旧版读取方忽略，不影响读取。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后重新部署并重跑 smoke。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机 `logos/environments.yaml` 与 `logos/logos.config.json`。

### 追溯

- 需求：AC-LOOP-PRECHECK-01～AC-LOOP-PRECHECK-10；功能规格：§2.117；决策：C01、C02。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.36 环境与分层问题不计入修复迭代安装态 smoke」。

## OpenLogos 0.16.37 本机测试环境发布（layered-lite-tier）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.37`**：这是本提案批准的交付版本（需求 AC-LAYERED-LITE-18）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.36`、提交 `18fcf043` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.36` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次部署成功、期间无其他部署时，为提交 `18fcf043`（0.16.36） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref`（`18fcf043`，0.16.36）只是观测值。

### 部署目标与授权边界

把「分层验收简易档与全量回归提醒」装进本机全局安装态（功能规格 §2.118）：

- `openlogos layered enable` 接受 `--lite`、`--proposal-only`；简易档下声明不可用不再扩大范围。
- 分层开启（两个档位）时，未扩大到全量且提案集合为空的验收以 `layered_set_empty` 判 FAIL。
- `openlogos layered status` 给出只读的集合预览 `plan`。
- 提案级验收、`openlogos layered status` 与 `openlogos status` 给出全量回归提醒。
- guard 的审批提示按档位区分；生成指令与 code-implementor 技能同步更新。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C05）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.37 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求；本仓已声明的验收要求不变。ST-S13-87 使用本仓 `cli/node_modules` 中已有的 vitest。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署；`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.36`；`npm view @miniidealab/openlogos@0.16.37 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-LAYERED-LITE-18、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.37`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.37]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：分层验收简易档——`openlogos layered enable --lite`（提案的「受影响场景」声明缺失或无效时不再扩大到按模块或全量）与 `--lite --proposal-only`（只跑本提案用例）；`openlogos layered status` 的只读集合预览 `plan`；提案级验收、`openlogos layered status` 与 `openlogos status` 的全量回归提醒 `release_debt`；验收历史 `layers` 摘要的 `tier`。
   - **Changed**：分层开启（完整档与简易档）时，未扩大到全量且验收集合为空的提案级验收改判 FAIL（`layered_set_empty`），不再「没跑任何用例就通过」；guard 对开启简易档的审批提示写明档位；code-implementor 技能在分层开启时交付前自测只跑集合预览中的用例。
   - **升级提示**：未开启分层的项目行为不变；已开启的项目按完整档；使用开关命令前先在项目执行一次 `openlogos sync`；存量项目要先让测试入口按清单选文件才省时；jest 与 JUnit 项目暂无入口模板。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.37`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S13-399～UT-S13-438、ST-S13-81～ST-S13-90、UT-S09-529～UT-S09-541、UT-S11-116～UT-S11-120、ST-S11-55；
  - S13 既有的分层验收、开启与自检、共享路径覆盖声明、按清单选文件与验收历史用例；
  - S32 既有的分层开启时切片 checkpoint 基线部分用例；
  - S09 既有的分层验收开关命令受限用例（UT-S09-507～UT-S09-517）与 S08 生成指令用例（UT-S08-97～UT-S08-100）；
  - S11 既有的 status 用例；S43 读取 `openlogos layered status --format json` 的用例（UT-S43-25）；
  - S27 的 loop 计次用例（`layered_set_empty` 照常计次）；
  - asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。
- **本仓自身已开启分层验收（完整档）**：本提案的验收集合不为空，不触发空集合判定；验收输出新增的 `layers.tier`、`release_debt` 为预期变化。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.37`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/spec/test-results.md`、`logos/spec/cli-json-output.md`、`logos/spec/pretooluse-guard.md`、`logos/spec/agents-md.md` 与 `logos/skills/code-implementor/SKILL.md` 应与根 `spec/`、`skills/` 的同名文件逐字节一致；
   - 根 `AGENTS.md` 与 `CLAUDE.md` 的「openlogos CLI 规则」一节末尾多出简易档一段，既有的分层验收开关一段逐字不变；
   - 项目内的 guard 副本更新为按档位给出审批提示的版本；
   - 本仓的 `logos/logos.config.json` 不因 sync 改变，档位仍为完整档——本方案不在本仓开启简易档；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.37 分层验收简易档安装态 smoke（SMOKE-core-412～421）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.37`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.36 之后：
  - 配置中的 `tier`、`proposal_only` 被旧版忽略，已开启简易档的项目按完整档验收（声明不可用时重新扩大），不会少验；
  - 空集合不再判 FAIL，恢复 0.16.36 的行为；
  - 0.16.37 期间写入的 `layers.tier` 被旧版读取方忽略，不影响读取；
  - 旧版不认识 `--lite`、`--proposal-only`，带这两个参数的开关命令按用法错误拒绝。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复后重新部署并重跑 smoke。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机 `logos/environments.yaml`；不在本仓执行开关命令、不改本仓 `logos/logos.config.json` 的档位。
- 不为用全局 CLI 推进的其他项目开启简易档：由各项目的用户自行决定并经宿主审批。

### 追溯

- 需求：AC-LAYERED-LITE-01～AC-LAYERED-LITE-18；功能规格：§2.118；决策：C01～C06。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.37 分层验收简易档安装态 smoke（SMOKE-core-412～421）」。

## OpenLogos 0.16.38 本机测试环境发布（fix-change-lint-delta-false-rejects）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.38`**：这是本提案批准的交付版本（需求 AC-LINT-DELTA-15）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.37`、提交 `e81507aa` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.37` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `e81507aa`（0.16.37 的第二次部署，即帮助文本修复后的制品） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `e81507aa`、`previous_ref` 为 `75072ef4`（两者都是 0.16.37：上一个提案在 smoke 回流后重新部署过一次），只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.37。此时要回到 0.16.37 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref e81507aa8510dd4b16cbed7edd396c43dc69680e`），并在部署记录中写明。

### 部署目标与授权边界

把「准入检查对合法 delta 的受理修正」装进本机全局安装态（功能规格 §2.119）：

- api 目录下未声明 `openapi` 的 JSON 只查重复键与语法，根不限类型。
- SQL delta 按可执行语句分为建表与增量迁移；增量迁移可以作为独立文件合并，不能整份替换建表文件。
- 页面原型文件名接受任何已登记模块的前缀。
- api-designer、db-designer、merge-executor、change-writer 四份技能同步修订。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C05）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署执行、smoke、archive 与 `git push` 各自是人类确认点，须用户逐次明确授权（`openlogos next --auto` 的 standing 授权按 CLAUDE.md 两档授权语义处理）。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.38 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求。SQLite 与 PostgreSQL 相关用例在本机没有对应适配器时按降级结论断言，不依赖数据库服务。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交后再部署；`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.37`；`npm view @miniidealab/openlogos@0.16.38 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-LINT-DELTA-15、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.38`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.38]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：`change-lint` / `merge` 不再拒绝三类合法 delta——`logos/resources/api/` 下未声明 `openapi` 的 JSON（只查重复键与语法，根可以是对象、数组或标量）；只修改已有表的 SQL 增量迁移（作为独立的迁移文件，只需 `ALTER TABLE` 或 `CREATE INDEX` 语句与迁移回滚说明）；其他已登记模块前缀的页面原型（`<模块>-NN-<slug>.html`）。
   - **Changed**：SQL delta 的种类按可执行语句判断，注释与字符串里的关键字不算，注释按项目的数据库方言识别；SQLite 项目的增量迁移不在空库执行，`change-lint` 给一条降级警告；MySQL 带版本号的可执行注释按 `tech_stack.database.version` 判断；`prototype_basename_invalid` 的提示列出可用的模块前缀；api-designer、db-designer、merge-executor、change-writer 技能同步。
   - **升级提示**：以前通过的 delta 结论不变；增量迁移不能用来整份替换已有的建表文件，请新建独立的迁移文件；已有 OpenAPI 文件的整文件替换内容必须保留 `openapi` 声明；使用前先在项目执行一次 `openlogos sync` 更新技能副本。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.38`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案的 UT-S39-94～UT-S39-112、ST-S39-36～ST-S39-39、UT-S35-240～UT-S35-244、ST-S35-40、UT-S09-542～UT-S09-548、ST-S09-223；
  - S39 既有的整文件协议用例：OpenAPI 与 SQL 整文件标记、SQL 分层校验与适配器路由、编排 JSON、Markdown 新建整文件；
  - S35 既有的 L4 non-Markdown 判定、降级留痕进 warnings、L7 UI 声明用例；
  - S09 既有的 UI-first 原型对账、provenance 与原型落盘用例（`core-` 前缀的期望不变）；
  - baseline 应用与 merge 修正路径（amend）中调用整文件校验入口的用例；
  - 技能插件副本与 asset-manifest 自洽用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。
- **本仓自身已开启分层验收（完整档）**：本提案触及 S39、S35、S09，提案级验收集合不为空。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.38`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/skills/api-designer/SKILL.md`、`logos/skills/db-designer/SKILL.md`、`logos/skills/merge-executor/SKILL.md`、`logos/skills/change-writer/SKILL.md` 应与根 `skills/` 的同名文件逐字节一致；
   - `logos/spec/proposal-ui-ux-first.md` 应与根 `spec/` 的同名文件逐字节一致；
   - 根 `AGENTS.md`、`CLAUDE.md` 与项目内的 guard 副本不应变化；
   - 本仓的 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 经授权执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.38 准入检查受理修正安装态 smoke（SMOKE-core-422～428）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.38`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.37 之后：
  - 三类 delta 重新被拒，用到它们的提案在回退期间无法合并；
  - 已经合并落盘的普通 JSON、迁移文件与原型不受影响，旧版不会回头校验已落盘的文件；
  - `tech_stack.database.version` 被旧版忽略。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**——安装态仍是旧制品时重跑 smoke 只会以同样原因失败。此时提案已过「待部署」阶段，`openlogos deploy --env test` 默认落到版本通道并以 `DEPLOY_REF_REQUIRED` 拒绝，重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机 `logos/environments.yaml`；不改本仓 `logos/logos.config.json` 与 `logos/logos-project.yaml`。
- 不替用全局 CLI 推进的其他项目（如 markdown6）重写它们被卡住的 delta：由各项目按新规则自行处理。

### 追溯

- 需求：AC-LINT-DELTA-01～AC-LINT-DELTA-16；功能规格：§2.119；决策：C01～C07。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.38 准入检查受理修正安装态 smoke（SMOKE-core-422～428）」。

## OpenLogos 0.16.39 本机测试环境发布（layered-decl-fail-and-flow-timeline）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.39`**：这是本提案批准的交付版本（需求 AC-LAYERED-STRICT-12）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.38`、提交 `cdec5c00` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.38` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `cdec5c00`（0.16.38） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `cdec5c00`、`previous_ref` 为 `e81507aa`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.38。此时要回到 0.16.38 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref cdec5c00a3bf3db16b5136bec57a8738433f9dbd`），并在部署记录中写明。

### 部署目标与授权边界

把「分层验收不再因提案缺陷扩大范围；批准方案时间」装进本机全局安装态（功能规格 §2.120）：

- 分层开启时，「受影响场景」声明不可用判 `layered_declaration_unusable`，提案起点不可用判 `layered_base_ref_unavailable`，都在执行测试之前；按模块扩大删除。
- change-lint 两条警告的文字；生成指令中简易档一段；change-writer 技能「受影响场景」段指引。
- `next --auto` 放行 plan-exit 时写入带 `approved_at` 的 `PLAN_APPROVED`。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C05）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：用户 2026-12-03 对本提案授予一镜到底的 standing 授权（部署、smoke、archive 不再逐门确认）；`git push` 与 Team 需求确认完成仍先问用户。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.39 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.38`；`npm view @miniidealab/openlogos@0.16.39 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-LAYERED-STRICT-12、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.39`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.39]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Changed**：分层验收开启时（完整档与简易档一致），提案「受影响场景」声明缺失、无效、`unknown` 或引用不存在的场景，提案级验收在执行测试之前判 FAIL（`layered_declaration_unusable`）；提案起点不可用（不是 git 仓库、guard 缺 `baseRef`、`baseRef` 本地不可达、差异计算失败）判 FAIL（`layered_base_ref_unavailable`，不计入修复迭代）；不再扩大到按模块或全量。声明 `shared_change: true` 与没有活跃提案时照常全量。简易档的 `layered_declaration_not_expanded` 警告不再产生。`change-lint` 两条警告文字说明将判失败。
   - **Added**：`openlogos next --auto` 放行「批准方案」门时，`PLAN_APPROVED` 写入 `{"schema":"openlogos/plan-approved@1","approved_at":…}`；verify JSON 新增 `layers.base_ref`。
   - **升级提示**：已开启分层验收的项目，在途提案的「受影响场景」段缺失或写成 `unknown` 时，升级后验收会失败——按报告补齐声明，说不清波及范围时声明 `shared_change: true`；不是 git 仓库的项目请关闭分层验收。使用前先在项目执行一次 `openlogos sync` 更新生成指令与技能副本。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.39`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案新增与改写的用例：UT-S13-439～UT-S13-450、ST-S13-91、ST-S13-92，以及改写的 UT-S13-228～232、234、236、237、271、272、293、307、310、311、314、379、382～385、394、401、403～406、ST-S13-78、81、82；UT-S24-37～UT-S24-41、ST-S24-16；UT-S35-231、UT-S35-236；
  - S13 既有的分层验收、共享路径覆盖声明、简易档、集合预览与发布级用例；
  - S32 切片 checkpoint 的基线部分用例（三层集合计算的调用方）；
  - S27 implement 循环的免计次用例；
  - S09 / S24 中 `PLAN_APPROVED` 的派生与 UI provenance 用例；
  - S08 生成指令用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。
- **本仓自身已开启分层验收（简易档）**：本提案的「受影响场景」段已评估为 `assessed`，提案级验收集合不为空。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.39`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - 根 `CLAUDE.md`、`AGENTS.md` 的简易档一段与 `spec/agents-md.md` 的新文案逐字一致，其余托管段不变；
   - `logos/skills/change-writer/SKILL.md` 与根 `skills/` 的同名文件逐字节一致；`logos/spec/` 下随本提案修改的规范与根 `spec/` 逐字节一致；
   - 本仓的 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.39 分层验收判失败与批准时间安装态 smoke（SMOKE-core-429～434）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.39`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.38 之后：
  - 声明不可用与起点不可用重新扩大范围，不再判失败；
  - 已写入的 `PLAN_APPROVED` JSON 照常被旧版按存在性读取，不受影响。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机 `logos/environments.yaml`；不改本仓 `logos/logos.config.json` 与 `logos/logos-project.yaml`。
- 不替用全局 CLI 推进的其他项目补「受影响场景」段。

### 追溯

- 需求：AC-LAYERED-STRICT-01～AC-LAYERED-STRICT-12、AC-PLAN-APPROVED-AT-01～03；功能规格：§2.120；决策：C01～C05。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.39 分层验收判失败与批准时间安装态 smoke（SMOKE-core-429～434）」。

## OpenLogos 0.16.40 本机测试环境发布（layered-two-tier-scope）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.40`**：这是本提案批准的交付版本（需求 AC-LAYERED-TWO-TIER-12）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.39`、提交 `8e39600b` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.39` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `8e39600b`（0.16.39） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `8e39600b`、`previous_ref` 为 `cdec5c00`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.39。此时要回到 0.16.39 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 8e39600ba170fdbd946b5da5cbfc1f0c0976fa6e`），并在部署记录中写明。

### 部署目标与授权边界

把「分层验收两档」装进本机全局安装态（功能规格 §2.121）：

- 简易档的提案级验收只执行本提案用例与主链路用例，不读声明与提案起点；完整档只纳入有 delta 的场景（与共享路径覆盖的场景）。
- 删除 `openlogos layered enable --proposal-only`；残留的 `proposal_only` 只给警告。
- change-lint 新警告 `affected_scenarios_without_delta`；生成指令简易档一段、guard 审批提示、change-writer 技能「受影响场景」段同步。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C05）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.40 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：不新增验收环境要求。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.39`；`npm view @miniidealab/openlogos@0.16.40 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-LAYERED-TWO-TIER-12、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.40`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.40]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Changed**：分层验收只有两个档位。简易档（`openlogos layered enable --lite`）的提案级验收只执行本提案用例与主链路用例，不评估受影响场景，「受影响场景」声明写坏、提案起点不可用时不再判失败；完整档的受影响场景只纳入有 delta 的场景与共享路径覆盖的场景，只在声明中写了的场景不再整场执行。
   - **Removed**：`openlogos layered enable --proposal-only`；配置中残留的 `verify.layered.proposal_only` 不生效，verify 与 `layered status` 给出警告 `layered_proposal_only_ignored`。
   - **Added**：change-lint 警告 `affected_scenarios_without_delta`；verify JSON 的 `layers.declaration.status` 新增 `not_evaluated`。
   - **升级提示**：已开启简易档的项目，提案级验收将不再执行受影响场景的用例——回归由主链路用例与发布前的 `openlogos verify --release` 承担；需要回归受影响场景的项目改用完整档。使用前先在项目执行一次 `openlogos sync` 更新生成指令、guard 与技能副本。
7. **部署时的检查**：部署后源码版本、候选包版本、部署回执 `candidate_version` 与全局 `--version` 都应为 `0.16.40`；任一不符即视为部署不符合本方案，按「失败处置与回滚」处理。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案新增与改写的用例：S13「分层验收两档测试」与随本变更修改的 S13 分层用例；S09「分层验收开关两档测试」与修改的 UT-S09-530、533、535、536、538～540；S35「声明了却没有 delta 的受影响场景测试」；S32 的 UT-S32-118、125、135；
  - S13 既有的分层验收、共享路径覆盖声明、简易档、集合预览、发布级与声明 / 起点判失败用例；
  - S09 / S08 的生成指令与 guard 档位提示用例；
  - S27 implement 循环的免计次用例。
- 版本相关的既有用例若断言具体版本号，随升版更新期望值。
- **本仓自身已开启分层验收（简易档）**：本提案自身的提案级验收在部署前仍由 0.16.39 的全局 CLI 执行时按旧规则计算集合；部署后的提案（含本提案归档前的复验）按新规则执行。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.40`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - 根 `CLAUDE.md`、`AGENTS.md` 的简易档一段与 `spec/agents-md.md` 的新文案逐字一致，其余托管段不变；
   - 项目内的 guard 副本与 `plugin/bin/guard-check` 逐字节一致；`logos/skills/change-writer/SKILL.md` 与根 `skills/` 的同名文件逐字节一致；`logos/spec/` 下随本提案修改的规范与根 `spec/` 逐字节一致；
   - 本仓的 `logos/logos.config.json` 不因 sync 改变（本仓配置没有 `proposal_only`）；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.40 分层验收两档安装态 smoke（SMOKE-core-435～440）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.40`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.39 之后：
  - 简易档重新执行受影响场景的用例，声明与起点不可用重新判失败；
  - `--proposal-only` 恢复可用；本版写入配置时删除的 `proposal_only` 键不会自动恢复。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机 `logos/environments.yaml`；不改本仓 `logos/logos.config.json` 与 `logos/logos-project.yaml`。
- 不替用全局 CLI 推进的其他项目删除残留的 `proposal_only` 或改写「受影响场景」段。

### 追溯

- 需求：AC-LAYERED-TWO-TIER-01～AC-LAYERED-TWO-TIER-12；功能规格：§2.121；决策：C01～C05。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.40 分层验收两档安装态 smoke（SMOKE-core-435～440）」。

## OpenLogos 0.16.41 本机测试环境发布（test-runners-jest-junit）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.41`**：这是本提案批准的交付版本（需求 AC-TEST-RUNNERS-13）。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.40`、提交 `8ae7c8a3` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.40` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `8ae7c8a3`（0.16.40） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `8ae7c8a3`、`previous_ref` 为 `8e39600b`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.40。此时要回到 0.16.40 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 8ae7c8a3bfc9f6498955e21b0b04d845ba3c38f1`），并在部署记录中写明。

### 部署目标与授权边界

把「按清单选文件扩展到 jest 与 JUnit」装进本机全局安装态（功能规格 §2.122）：随包分发的 `spec/test-results.md` 新增 jest 与 JUnit（Maven / Gradle）的入口与 reporter 模板，code-implementor 技能第四步为这两类项目生成入口。`openlogos select-tests` 与 verify 的行为不变。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C04）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.41 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **验收环境前置**：`logos/logos.config.json` 的 `verify.requirements.commands` 含 `java`、`mvn`、`gradle`（本机已有 Java 17、Maven 3.9、Gradle 9.9）；cli 开发依赖含 jest。
3. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
4. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.40`；`npm view @miniidealab/openlogos@0.16.41 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订 AC-TEST-RUNNERS-13、本节与安装态 smoke 中的版本号。
5. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.41`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
6. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.41]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：按清单选文件的测试入口支持 jest（Node 入口 + jest 测试环境，按叶用例本名筛选）与 Java（JUnit 5、经 Vintage 引擎的 JUnit 4；JUnit Platform 结果监听器与发现后过滤器，Maven / Gradle 共用的 Node 入口）；code-implementor 技能为 jest、Maven、Gradle 项目生成入口与配套文件。
   - **接入提示**：Java 项目须让 `junit-platform-launcher` 在测试编译期可见，Gradle 原测试命令须带 `--rerun`（Gradle 7.6 起）；使用前先在项目执行一次 `openlogos sync` 更新技能与规范副本。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案新增的用例：S13「按清单选文件：jest 与 JUnit 测试」（UT-S13-458～469、ST-S13-94～98）；
  - S13 既有的「按清单选测试文件测试」（UT-S13-327～344、ST-S13-59～64）与 S08 的技能托管副本用例；
  - 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.41`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执（`candidate_entry_sha256`）；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/spec/test-results.md` 与根 `spec/` 的同名文件逐字节一致；`logos/skills/code-implementor/` 与根 `skills/` 的同名文件逐字节一致；
   - 根 `CLAUDE.md`、`AGENTS.md` 的托管段不变；本仓 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push；sync 改动 `.claude/settings.json` 时按前几版部署记录同样还原（Team #23）。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.41 jest 与 JUnit 入口安装态 smoke（SMOKE-core-441～445）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.41`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.40 之后，全局包内的规范与技能不再含 jest 与 JUnit 的模板；已按模板接入的项目文件不受影响。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改本仓 `logos/logos-project.yaml`。

### 追溯

- 需求：AC-TEST-RUNNERS-01～AC-TEST-RUNNERS-13；功能规格：§2.122；决策：C01～C04。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.41 jest 与 JUnit 入口安装态 smoke（SMOKE-core-441～445）」。

## OpenLogos 0.16.42 本机测试环境发布（fix-hook-skill-vitest-e2big）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.42`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.41`、提交 `8dc963b6` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.41` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `8dc963b6`（0.16.41） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `8dc963b6`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.41。此时要回到 0.16.41 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 8dc963b6ec8a232e5cbe0a9916bbb5641569f123`），并在部署记录中写明。

### 部署目标与授权边界

把三处修复装进本机全局安装态：SessionStart 托管识别封闭表的宿主等价行（功能规格 §2.105.4，Team #23）、change-writer 技能与变更管理规范去掉已废止的规格闭包要求（Team #21）、vitest 入口模板的 E2BIG 回退（功能规格 §2.112.7，Team #25）。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.42 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.41`；`npm view @miniidealab/openlogos@0.16.42 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.42`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.42]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：`openlogos sync` / `init` 不再在 RunLogos 改写过的 `.claude/settings.json` 中重复追加 SessionStart hook——launcher 文件在场时，RunLogos 的 `openlogos-phase-launcher.cjs` 条目被认作已注册的托管入口，已重复的条目收敛为一条；launcher 文件不在场时行为不变（#23）。
   - **Fixed**：change-writer 技能删除已于 0.15.0 废止的「按触达目标形成规格闭包」一节，场景 CREATE 模板与变更管理规范的适用条件改为「delta 新建场景文档」（#21）。
   - **Fixed**：vitest 入口模板在收窄启动被系统以 E2BIG 拒绝时执行一次原测试命令，与 jest、Maven / Gradle 入口一致（#25）。
   - **接入提示**：使用前在项目执行一次 `openlogos sync` 更新技能与规范副本；已按旧模板生成的 vitest 入口不会被自动改写，可按新模板补上 E2BIG 回退那一行。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案新增的用例：UT-S01-150、UT-S08-101、UT-S09-553、UT-S13-470；
  - 修改说明的 UT-S01-148，以及 S01、S08 既有的 Claude hook 封闭表用例（UT-S01-145、UT-S01-147～149、ST-S01-34、UT-S08-60、UT-S08-75 与「sync 按封闭表迁移 Claude hook」一组）；
  - S13 既有的「按清单选测试文件测试」（UT-S13-327～344、ST-S13-59～64）与「按清单选文件：jest 与 JUnit 测试」（UT-S13-458～469、ST-S13-94～98）；
  - 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.42`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执（`candidate_entry_sha256`）；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/spec/` 与根 `spec/` 的同名文件逐字节一致；`logos/skills/change-writer/` 与根 `skills/` 的同名文件逐字节一致；
   - **#23 的实机读回**：本仓 `.claude/settings.json` 的 SessionStart 只有 RunLogos launcher 一条（launcher 文件在场），sync 不再追加第二条；该文件中按封闭表历史行迁移产生的其它改动（如 `$CLAUDE_PROJECT_DIR` 改为 `${CLAUDE_PROJECT_DIR}`）属于既有迁移，随部署记录一起提交，**不再**整文件还原；
   - 根 `CLAUDE.md`、`AGENTS.md` 的托管段不变；本仓 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.42 hook 宿主等价行、技能与 vitest 入口安装态 smoke（SMOKE-core-446～448）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.42`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.41 之后，`sync` 会重新在 RunLogos 改写过的项目中追加重复的 SessionStart 条目，技能恢复旧文字；已同步到项目的文件不随回退改变。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改本仓 `logos/logos-project.yaml`；不改 RunLogos。

### 追溯

- Team 需求：openlogos #21、#23、#25；功能规格：§2.105.4、§2.112.7；决策：C01～C04。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.42 hook 宿主等价行、技能与 vitest 入口安装态 smoke（SMOKE-core-446～448）」。

## OpenLogos 0.16.43 本机测试环境发布（merged-target-protection）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.43`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.42`、提交 `41c96891` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.42` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `41c96891`（0.16.42） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `41c96891`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.42。此时要回到 0.16.42 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 41c968910681a0053bab656624fbab820f160ca8`），并在部署记录中写明。

### 部署目标与授权边界

把合并目标保护与漂移自愈装进本机全局安装态（功能规格 §2.123，Team #26）：合并基线存合并后内容、可采用漂移自动采用、`merge --restore-drift` 存补丁后按 delta 写回、写回前态核对与部分提交恢复、`status` 的 `spec_amend` 漂移分类，以及 guard 对合并目标的拒绝与事后报告。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.43 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.42`；`npm view @miniidealab/openlogos@0.16.43 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.43`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.43]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：合并记录为每个合并目标存合并后内容（`after.git_blob`）。
   - **Changed**：已合并提案的 delta 修改后，若主文档被直接改成与新 delta 合并结果逐字相同的内容，`openlogos merge` 自动采用、不再以 `MERGE_AMEND_DRIFT` 拒绝；`status` 的 `spec_amend` 同判，新增 `drift_adoptable` / `drift_blocked`（#26）。
   - **Added**：`openlogos merge <slug> --restore-drift`：把 delta 之外的直接改动存为提案目录 `reviews/drift/` 下的补丁，再按 delta 写回，结果为 `drift-restored`；写回时目标再被保存则返回 `MERGE_AMEND_DRIFT_CHANGED`（#26）。
   - **Added**：Claude Code、ZCode、Qoder、WorkBuddy 的 guard 在提案合并后、归档前拒绝直接写合并目标；Bash 写入与 Cursor 编辑事后报告（#26）。
   - **接入提示**：使用前在项目执行一次 `openlogos sync` 更新 guard、生成指令与技能副本。升级前已合并的提案没有 `after.git_blob`，需要还原时按功能规格 §2.123.5 的顺序取合并后内容。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`、`npm run build`。
- 范围包括：
  - 本提案新增的用例：UT-S09-554～567、ST-S09-224、UT-S11-121；
  - 既有的增量修正用例（S09「已合并提案的增量修正」一组）与 S11「已合并提案的增量修正只读投影」一组；拒绝边界 ③ 语义变化后，断言「任何漂移都拒绝」的既有用例按 §2.69.4.6 修订期望；
  - guard 既有用例（Claude Code `guard-check` 与 ZCode / Qoder / WorkBuddy / Cursor 运行时）与生成指令既有用例（UT-S08-97～UT-S08-100、UT-S09-540、UT-S09-541、UT-S13-450）；
  - 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.43`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执（`candidate_entry_sha256`）；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/spec/` 与根 `spec/` 的同名文件逐字节一致；`logos/skills/` 中 change-writer、merge-executor、code-implementor 与根 `skills/` 的同名文件逐字节一致；
   - 根 `CLAUDE.md`、`AGENTS.md` 的托管段在「保护范围配置」一条之后多出「合并之后改规格」一条，其余不变；
   - 项目内 guard 副本含合并目标判定；本仓 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.43 合并目标保护安装态 smoke（SMOKE-core-449～451）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.43`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.42 之后，guard 不再拒绝直接写合并目标，`--restore-drift` 不可用；已写入 `SPEC_MERGED` 的 `after` 与 `drift` 字段被旧版本忽略，旧版本遇漂移照旧拒绝。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移：`SPEC_MERGED` 只新增可选字段，旧记录照常可读。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改本仓 `logos/logos-project.yaml`；不改 RunLogos。

### 追溯

- Team 需求：openlogos #26；功能规格：§2.123、§2.69.2、§2.69.4.6、§2.69.4.8；决策：C01～C10。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.43 合并目标保护安装态 smoke（SMOKE-core-449～451）」。

## OpenLogos 0.16.44 本机测试环境发布（flow-marker-timestamps）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.44`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.43`、提交 `758d8f66` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.43` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `758d8f66`（0.16.43） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `758d8f66`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.43。此时要回到 0.16.43 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 758d8f662ccdbefb33f4c7d727f52fa23d47474d`），并在部署记录中写明。

### 部署目标与授权边界

把流程标记的时间字段装进本机全局安装态（功能规格 §2.124，Team #24）：`openlogos merge` 首次合并（有无 delta）在 `SPEC_MERGED` 写 `started_at`；`writePlanApprovedMarker` 带原型确认信息的写入带 `approved_at` 并保留已有时间；`next --auto` 首次批准写 `approved_at` 的既有行为不变。RunLogos driver 调用的是本机全局 `openlogos`，只有安装后新提案的流程标记才带时间。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C03）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.44 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存，验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.43`；`npm view @miniidealab/openlogos@0.16.44 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.44`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.44]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：`openlogos merge` 首次合并（有无 delta）写入的 `SPEC_MERGED` 新增 `started_at`（本次命令开始时刻），增量修正不改写（#24）。
   - **Changed**：`PLAN_APPROVED` 的时间字段定为所有写入方的内容约定：写入必带 `approved_at`，可选 `requested_at`，改写时保留合法的已有时间；`writePlanApprovedMarker` 带原型确认信息的写入带 `approved_at`（#24）。`next --auto` 的写入行为不变。
   - **Fixed**：UT-S09-541 的允许差异补上 0.16.43 新增的「合并之后改规格」一条（仅测试）。
   - **接入提示**：不回填存量提案的时间；读取方须容忍缺失的 `started_at` / `approved_at` / `requested_at`。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后、部署前复跑以下检查，必须全绿（上一版本在部署后才补跑全量，本次须在部署前完成）：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`（全量）、`npm run build`。
- 范围包括：
  - 本提案新增的用例：UT-S24-42～46、UT-S09-568～571、ST-S09-225；修改的 UT-S09-541；
  - 既有的批准时间用例 UT-S24-37～41、ST-S24-16 与 UI provenance 用例（`s09-ui-provenance`）；
  - 既有的合并与增量修正用例（S09「已合并提案的增量修正」一组、merged-target-protection 一组 UT-S09-554～567、ST-S09-224），确认 `SPEC_MERGED` 新增字段不影响摘要短路、漂移分类与修正记录；
  - 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.44`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执（`candidate_entry_sha256`）；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期变化与读回：
   - `logos/spec/` 与根 `spec/` 的同名文件逐字节一致（`flow-spec.md`、`change-management.md`、`cli-json-output.md` 随本提案更新）；
   - 根 `CLAUDE.md`、`AGENTS.md` 的托管段不因本提案变化；本仓 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.44 流程标记时间字段安装态 smoke（SMOKE-core-452～453）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.44`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.43 之后，新的 `SPEC_MERGED` 不再带 `started_at`；已写入的 `started_at` 被旧版本忽略，旧版本读取不受影响。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**。重新部署须显式传 `--channel proposal`；部署记录写明这是第几次部署，以及显式回退目标因此发生的变化。
- 本次无数据迁移：`SPEC_MERGED` 与 `PLAN_APPROVED` 只新增或保留可选字段，旧记录照常可读，不回填。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改本仓 `logos/logos-project.yaml`；不改 RunLogos 与 Team。

### 追溯

- Team 需求：openlogos #24；功能规格：§2.124、§2.69.2、§2.120.7、§2.120.8；决策：C01～C07。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.44 流程标记时间字段安装态 smoke（SMOKE-core-452～453）」。

## OpenLogos 0.16.45 本机测试环境发布（default-deploy-env-and-spec-debt）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.45`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.44`、提交 `22e28c20` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.44` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `22e28c20`（0.16.44） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `22e28c20`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.44。此时要回到 0.16.44 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 22e28c205132be7663664535a597aca29c0d8a11`），并在部署记录中写明。

### 部署目标与授权边界

把「提案默认环境即默认部署」与规格欠账的修正装进本机全局安装态（功能规格 §2.125，Team #28、#29）：`openlogos change` 按适用的提案默认环境预填「部署影响」与 `[deploy]` 段；部署决定解析支持英文「Deployment Impact」；change-writer / deployment-designer 技能与随包规范按 D16 更新。RunLogos driver 调用的是本机全局 `openlogos`，只有安装后新提案才按新语义生成。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，决策 C04）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.45 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。
- **配套发布条件（C11）**：RunLogos 环境管理面板保存默认环境前的确认文案须同期改为「新提案默认部署到该环境」，由 RunLogos 侧立项交付；部署记录写明本仓已交付、面板一侧的交付状态。

### 部署前置与版本

1. 本提案 delta 已 merge（决策记录经 merge-executor 取号为 D16），`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存（新文件以 `git add -f`），验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.44`；`npm view @miniidealab/openlogos@0.16.45 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.45`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.45]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Changed**：配置了 `proposal_default_env` 的项目，新提案默认需要部署到该环境，纯文档提案也一样；用户明确说「这次不部署」时才不部署并写明理由（D16 取代 D15 中「只决定部署到哪里」一条，#28）。`openlogos change` 据此预填「部署影响」与 `[deploy]` 段。
   - **Fixed**：英文提案的「Deployment Impact」（Deployment required / Smoke required / Deployment reason）此前不被流程派生与 change-lint 读取，现与中文同样生效。
   - **Docs**：`VERIFY_PROPOSAL_BUSY` 登记进 `spec/cli-json-output.md`；S09 场景 EX 编号改为跨两份场景文档唯一（#29）。
   - **接入提示**：① 已配置提案默认环境的项目，升级后新建提案默认部署，删除 `proposal_default_env` 即恢复逐案判断；② 升级前已存在的英文提案中明确填写的部署与冒烟决定自本版起生效（例如 `Smoke required: no` 的提案部署后不再进入冒烟步骤）；③ RunLogos 环境面板的确认文案须同期更新（配套版本见 RunLogos 发布说明）。

### 源码回归范围

部署前的 verify 负责源码回归，脚本不跑测试。升版后、部署前复跑以下检查，必须全绿：

- `cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm test`（全量）、`npm run build`。
- 范围包括：
  - 本提案新增的用例：UT-S09-573～578、ST-S09-226；修改的 UT-S41-22（`cli/test/s41-proposal-default-env.test.ts`）；
  - 既有的部署决定与一致性用例（中文「部署影响」解析、change-lint L5、`proposal_step` 部署相关派生）与提案模板基准用例（`proposalTemplate` / `tasksTemplate` 相关）；
  - 版本相关的既有用例若断言具体版本号，随升版更新期望值。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：全局 `--version` 等于 `0.16.45` 且等于回执 `candidate_version` 与源码候选版本；入口 realpath 与 SHA-256 等于回执；记录候选 tarball 与回滚制品的路径与 SHA-256、回执的 `previous_version` 与 `previous_entry_sha256`；部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期读回：`logos/spec/` 与根 `spec/` 的 `environments.md`、`cli-json-output.md` 逐字节一致；`logos/skills/` 中 change-writer、deployment-designer 与根 `skills/` 逐字节一致；根 `AGENTS.md`、`CLAUDE.md`、`.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：本次行为用例「OpenLogos 0.16.45 提案默认环境即默认部署安装态 smoke（SMOKE-core-454～455）」；通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.45`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`；视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。回退到 0.16.44 之后，脚手架不再预填部署、英文「Deployment Impact」重新不被读取。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：登记表结构与提案标记不变。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改 RunLogos。

### 追溯

- Team 需求：openlogos #28、#29；功能规格：§2.125、§2.93.1；决策：D16、D15、D04；提案决策：C01～C11。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.45 提案默认环境即默认部署安装态 smoke（SMOKE-core-454～455）」。

## OpenLogos 0.16.46 本机测试环境发布（guard-readonly-registry-access）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、源码回归范围、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.46`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.45`、提交 `1c8f6531` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.45` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `1c8f6531`（0.16.45） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `1c8f6531`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.45。此时要回到 0.16.45 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 1c8f653153a3ac52505070f34b7e8d9bac2cb551`），并在部署记录中写明。

### 部署目标与授权边界

把已配置门禁登记表的 shell 文本识别收窄装进本机全局安装态（功能规格 §2.126，Team #30）。guard 随全局包分发，经 `openlogos sync` 部署到各项目的 `.claude/openlogos/bin/guard-check` 与 Cursor 插件副本。只有安装新版本并在项目内 sync 后，只读取登记表的命令才不再被误拒。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C02）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.46 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交，`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认 merge 后的规格、切片代码与验收报告都已提交、工作区干净。`logos/resources/` 与 `.claude/` 下的已跟踪文件以 `git add -u -- <path>` 暂存（新文件以 `git add -f`），验收历史以 `git add -f -- logos/resources/verify/history/` 暂存。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.45`；`npm view @miniidealab/openlogos@0.16.46 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.46`，由脚本一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。升版后再改动随包文件（guard 脚本、Cursor 运行时、规范）时，须重新 `npm run build` 并执行 `node cli/scripts/build-asset-manifest.mjs`。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.46]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：登记表配置了部署门禁后，只读取它的 shell 命令（带 `2>/dev/null`、`2>&1`，或把内容重定向到其他文件）不再被 guard 当作写入拒绝。guard 改为先识别引号与完整重定向操作符、再按命令段判定，重定向只在目标为登记表时才算写入。Claude Code 与 Cursor 同口径（#30）。
   - **安全**：所有可确定写入、移动、删除登记表的形态仍被拒绝。heredoc 正文、命令替换中提到登记表，或写入目标含变量、通配时，按整条命令保守拒绝。
   - **接入提示**：升级后须在各项目执行 `openlogos sync`，更新项目内的 guard 副本。

### 源码回归范围

本仓已开启分层验收（简易档），提案级测试职责由 `openlogos verify` 承担，部署脚本不跑测试（delta-r1 F5）。升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`，随后执行 `node cli/scripts/build-asset-manifest.mjs` 重算随包清单，确认工作区中 `cli/asset-manifest.json` 与随包文件一致。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试，包括：
  - 本提案用例 UT-S09-579～584、ST-S09-227；
  - 主链路用例；
  - 本提案验收集合里断言具体版本号、随升版更新期望值的用例。

  `plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS（部署前置第 1 条）。
- **全量回归**：需要发布级全量证据时（如准备公开发布），按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.46`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期读回：
   - `.claude/openlogos/bin/guard-check` 与全局包内的 guard 逐字节一致。定位方法（delta-r1 F1）：从已核验的全局入口 realpath 向上找到包根（含 `package.json` 且 `name` 为 `@miniidealab/openlogos` 的目录），按包根下 `asset-manifest.json` 登记的路径 `claude-plugin-template/bin/guard-check` 读取。打包时源码目录 `plugin/` 被复制为 `claude-plugin-template/`，包内没有 `plugin/bin/`；
   - `logos/spec/pretooluse-guard.md` 与根 `spec/pretooluse-guard.md` 逐字节一致；
   - 根 `AGENTS.md`、`CLAUDE.md`、`.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **本仓实测**：sync 后在本仓以 Bash 执行一次 `grep -n proposal_default_env logos/environments.yaml 2>/dev/null`，应不被 guard 拒绝并输出 `proposal_default_env: test`；结果写入部署记录。
4. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
5. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.46 已配置门禁登记表只读命令放行安装态 smoke（SMOKE-core-456～457）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.46`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：
  1. 先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对；
  2. 再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装；
  3. 回退后在本仓执行 `openlogos sync`，使项目内 guard 副本回到 0.16.45。此后只读取登记表的命令恢复为按整条命令判定，即又会被误拒。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：登记表、guard 状态与提案标记的结构不变。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改 RunLogos。

### 追溯

- Team 需求：openlogos #30。
- 规格依据：功能规格 §2.126、§2.95.5；`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」；提案决策 C01～C05。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.46 已配置门禁登记表只读命令放行安装态 smoke（SMOKE-core-456～457）」。

## OpenLogos 0.16.47 本机测试环境发布（bundle-assets-and-decision-sync）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、部署前检查、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.47`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.46`、提交 `4d366ae7` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.46` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `4d366ae7`（0.16.46） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `4d366ae7`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.46。此时要回到 0.16.46 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 4d366ae76c46dd2a46f74e74aa9b26b81090aa0c`），并在部署记录中写明。

### 部署目标与授权边界

把规格提交清单、决策计数器对齐、生成的指令文件第 5 步与重建后的插件技能副本装进本机全局安装态（功能规格 §2.127，Team #31、#32）。RunLogos driver 调用的是本机全局 `openlogos`，只有安装后合并才输出 `commit_paths` 并对齐计数器；指令文件第 5 步要在各项目执行 `openlogos sync` 后才更新。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C03）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.47 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交；本仓已执行 `node scripts/release-gate.mjs apply`，本机 `verify.pre_run_command` 为 `cd cli && node scripts/test-with-assets-check.mjs`；`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认合并后的规格、切片代码与验收报告都已提交、工作区干净。
   - `logos/resources/` 下新建的规格按本次合并的 `commit_paths` 以 `git add -f` 暂存，已跟踪文件以 `git add -u -- <path>` 暂存；
   - 验收历史以 `git add -f -- logos/resources/verify/history/` 暂存；
   - 一次性补齐的 D03、D05、D13、D14 与 S41～S46 场景文档以 `git add -f` 随代码提交（功能规格 §2.127.5）。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.46`；`npm view @miniidealab/openlogos@0.16.47 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.47`。本提案实现后，该脚本以 `--source repo` 调用清单生成器，一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。升版后再改随包文件时，执行 `cd cli && npm run build`，随包资产生成步骤会自动重建插件技能副本并重算清单。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.47]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：
     - `openlogos merge` 不更新 `decision_counter.next_id`。现在每次合并与资源索引一并对齐到「已落盘最大编号 + 1」，只升不降（#32）。
     - 合并新写出、被 `.gitignore` 排除的规格文件不会随规格提交入库。现在 `openlogos merge` 给出规格提交清单（JSON `commit_paths`）与 `git add -f` 提示，中断后重试可以取回同一份清单（#32）。
   - **Changed**：
     - 生成的 AI 指令文件变更流程第 5 步写明按规格提交清单强制入库。
     - Claude 插件随包的技能副本按源技能全部重建：刷新 8 个过期副本，新增 brownfield-adopter、slice-planner（#31）。
   - **开发**：`npm run build` 与测试编译自动重建插件技能副本并重算随包清单，CI 与验收中只校验；清单生成器须以 `--source repo` / `--source package` 指定来源（#31）。
   - **接入提示**：升级后在各项目执行 `openlogos sync`，更新 AGENTS.md / CLAUDE.md 第 5 步；计数器落后的项目会在下一次合并时自动前移。本仓已有检出执行一次 `node scripts/release-gate.mjs apply`，把本机验收预跑命令迁移为显式资产校验入口。

### 部署前检查

部署前的 verify 负责提案级回归，脚本不跑测试。本仓已开启分层验收（简易档），升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`。`npm run build` 会执行随包资产生成步骤，之后工作区不应再有派生文件变化；若有，提交后再部署。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试（本提案用例 UT-S08-102～108、ST-S08-46、UT-S09-585～591、ST-S09-228 与主链路用例）。`plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS（部署前置第 1 条）。
- **全量回归**：需要发布级全量证据时，按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.47`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期读回：
   - 根 `CLAUDE.md`、`AGENTS.md` 变更流程第 5 步含「按 `openlogos merge` 给出的规格提交清单强制入库」字样，其余内容只随指令模板变化；
   - `logos/spec/` 中 `cli-json-output.md`、`change-management.md` 与根 `spec/` 逐字节一致；
   - `.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.47 随包资产与合并产物入库安装态 smoke（SMOKE-core-458～459）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～SMOKE-core-271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.47`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：
  1. 先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对；
  2. 再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装；
  3. 回退后在本仓执行 `openlogos sync`，使指令文件回到 0.16.46 的第 5 步。已写入 `SPEC_MERGED` 的 `commit_paths` 与已前移的计数器对旧版本无害：旧版本忽略多出的字段，计数器只升不降。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：`SPEC_MERGED` 只新增可选字段，登记表与提案标记结构不变。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改 `.gitignore` 与托管 `.gitignore` 区块；不改本机的环境登记表；不改 RunLogos。

### 追溯

- Team 需求：openlogos #31、#32。
- 规格依据：功能规格 §2.127；`spec/cli-json-output.md`「openlogos merge 规格提交清单」；`spec/change-management.md`「合并后的规格提交：按规格提交清单入库」；提案决策 C01～C08。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.47 随包资产与合并产物入库安装态 smoke（SMOKE-core-458～459）」。

## OpenLogos 0.16.48 本机测试环境发布（cursor-heredoc-redirect-parse）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、部署前检查、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.48`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.47`、提交 `b011bfd7` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.47` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `b011bfd7`（0.16.47） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时观测到的 `test.current_ref` 为 `b011bfd7f6b27f7adfabdca83a9421f83dfb0a3f`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.47。此时要回到 0.16.47 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref b011bfd7f6b27f7adfabdca83a9421f83dfb0a3f`），并在部署记录中写明。

### 部署目标与授权边界

把 Cursor 活跃提案下的 shell 重定向识别（功能规格 §2.128，Team #33）装进本机全局安装态。修复随全局包的 `cursor-plugin-template/hooks/runtime.cjs` 分发，各 Cursor 项目执行 `openlogos sync` 后，`.cursor/hooks/openlogos-runtime.cjs` 才换成新版本。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C01）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.48 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交；`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认合并后的规格、切片代码与验收报告都已提交、工作区干净。
   - 合并后的规格按本次 `openlogos merge` 给出的规格提交清单 `commit_paths` 以 `git add -f -- <清单>` 暂存；
   - 验收历史以 `git add -f -- logos/resources/verify/history/` 暂存；
   - 不执行无路径参数的 `git add -u` / `git add .`。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.47`；`npm view @miniidealab/openlogos@0.16.48 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.48`，一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。升版后再改随包文件（如 `plugin-cursor/hooks/runtime.cjs`）时，执行 `cd cli && npm run build`，随包资产生成步骤会重建派生文件并重算清单。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.48]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：Cursor 在有活跃提案时把 heredoc 交给解释器的脚本正文里的比较符（如 `print(len(label) > 0)`）当作 shell 重定向，在 plan / delta 阶段误拒只读脚本。现在重定向由共享 Bash 解析器识别（#33）。
   - **Changed**：Cursor 在有活跃提案时：
     - 命令中的全部输出重定向逐个判定；
     - 不带空格的重定向也会识别；
     - 相对目标以 hook 输入的 `cwd` 为基准并考虑命令中的 `cd`；
     - 写向项目根之外的重定向不再判定（与根规范「管辖边界」一致）；
     - 可能被 shell 执行或展开的 heredoc 正文仍按写入处理。

     安全白名单优先、同一命令中重定向与其他写入模式并存时的处理、无活跃提案与 Windows 下的判定都不变。
   - **接入提示**：升级后在使用 Cursor 的项目执行 `openlogos sync`，更新 `.cursor/hooks/openlogos-runtime.cjs`。

### 部署前检查

部署前的 verify 负责提案级回归，脚本不跑测试。本仓已开启分层验收（简易档），升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`。`npm run build` 会执行随包资产生成步骤，之后工作区不应再有派生文件变化；若有，提交后再部署。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试（本提案用例 UT-S09-592～599、ST-S09-229 与主链路用例）。`plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS（部署前置第 1 条）。
- **全量回归**：需要发布级全量证据时，按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.48`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。本仓不使用 Cursor（无 `.cursor/hooks/`），预期读回：
   - `logos/spec/pretooluse-guard.md` 与根 `spec/pretooluse-guard.md` 逐字节一致；
   - 根 `CLAUDE.md`、`AGENTS.md` 只随指令模板变化（本提案不改模板，预期不变）；
   - `.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.48 Cursor 活跃提案下的 shell 重定向识别安装态 smoke（SMOKE-core-460～461）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.48`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：
  1. 先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对；
  2. 再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装；
  3. 回退后在本仓执行 `openlogos sync`；使用 Cursor 的项目各自 sync 后恢复 0.16.47 的运行时。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：只改 Cursor 运行时的事前判定，不改任何持久化结构。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改共享引擎 `plugin/bin/guard-post-check.cjs`、Claude Code `guard-check` 与其他宿主适配层；不改本机的环境登记表；不改 RunLogos。

### 追溯

- Team 需求：openlogos #33。
- 规格依据：功能规格 §2.128；`spec/pretooluse-guard.md`「Cursor hooks 部分强度门禁适配合同 > 事件字段归一化」；提案决策 C01～C06。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.48 Cursor 活跃提案下的 shell 重定向识别安装态 smoke（SMOKE-core-460～461）」。

## OpenLogos 0.16.49 本机测试环境发布（delta-heading-depth-guidance）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、部署前检查、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.49`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.48`、提交 `9bceeaa8` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.48` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `9bceeaa8`（0.16.48） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时依据上一批部署记录（deploy daf06a60）得到的 `test.current_ref` 为 `9bceeaa8aa47086117e8ccd20ffebc5221cce57b`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.48。此时要回到 0.16.48 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 9bceeaa8aa47086117e8ccd20ffebc5221cce57b`），并在部署记录中写明。

### 部署目标与授权边界

把 change-lint 的正文标题重定位越界违规（功能规格 §2.129，Team #35）与 change-writer 的新建文档写法（Team #36）装进本机全局安装态。CLI 修复随全局包立即生效；技能随包的 `skills/change-writer/` 与插件模板分发，各项目执行 `openlogos sync` 后才换上新技能。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C01）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.49 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交；`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认合并后的规格、切片代码与验收报告都已提交、工作区干净。
   - 合并后的规格按本次 `openlogos merge` 给出的规格提交清单 `commit_paths` 以 `git add -f -- <清单>` 暂存；
   - 验收历史以 `git add -f -- logos/resources/verify/history/` 暂存；
   - 不执行无路径参数的 `git add -u` / `git add .`。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.48`；`npm view @miniidealab/openlogos@0.16.49 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.49`，一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。合并后根 `skills/change-writer/` 变化，执行 `cd cli && npm run build`，随包资产生成步骤会重建插件技能副本并重算清单。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.49]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Fixed**：delta 正文标题按重定位规则下沉后超过 H6 时，`openlogos change-lint` 与 `openlogos merge` 以未捕获异常退出（#35）。现在报 L4 违规 `delta_heading_too_deep`（exit 2），写明越界的段、标题与级别并给出改法；merge 按 change-lint 未通过拒绝。只含 `MODIFIED` 的越界 delta 也在 lint 阶段报出。
   - **Changed**：change-writer 技能写明正文标题的重定位规则（顶层 `ADDED` 段正文标题最多相差 3 级）与新建整篇文档的两种写法（整文件封装、章节 `ADDED`）；S39 场景模板不再在段内重复 `ADDED` 标题（#36）。
   - **接入提示**：升级后在各项目执行 `openlogos sync`，更新 change-writer 技能。

### 部署前检查

部署前的 verify 负责提案级回归，脚本不跑测试。本仓已开启分层验收（简易档），升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`。`npm run build` 会执行随包资产生成步骤，之后工作区不应再有派生文件变化；若有，提交后再部署。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试（本提案用例 UT-S35-251～259、ST-S35-41～42 与主链路用例）。`plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS（部署前置第 1 条）。
- **全量回归**：需要发布级全量证据时，按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.49`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期读回：
   - `logos/skills/change-writer/SKILL.md` 与根 `skills/change-writer/SKILL.md` 逐字节一致；
   - `logos/spec/cli-json-output.md` 与根 `spec/cli-json-output.md` 逐字节一致；
   - 根 `CLAUDE.md`、`AGENTS.md` 只随指令模板变化（本提案不改模板，预期不变）；
   - `.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.49 正文标题重定位越界安装态 smoke（SMOKE-core-462～463）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.49`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：
  1. 先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对；
  2. 再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装；
  3. 回退后在本仓执行 `openlogos sync`，恢复 0.16.48 的技能副本。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：只改 change-lint 的违规报告与技能文本，不改任何持久化结构。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不改标题重定位规则与 Markdown 整文件通道的受理条件；不改本机的环境登记表；不改 RunLogos。

### 追溯

- Team 需求：openlogos #35、#36。
- 规格依据：功能规格 §2.129；`spec/cli-json-output.md`「change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）」；提案决策 C01～C05。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.49 正文标题重定位越界安装态 smoke（SMOKE-core-462～463）」。

## OpenLogos 0.16.50 本机测试环境发布（external-env-definition）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、部署前检查、本仓 `openlogos sync` 与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.50`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.49`、提交 `3c75da29` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.49` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `3c75da29`（0.16.49） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时依据上一批部署记录（deploy 5b3c9fdd）得到的 `test.current_ref` 为 `3c75da296f90a3bd5199b7ba394c96781206e604`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.49。此时要回到 0.16.49 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 3c75da296f90a3bd5199b7ba394c96781206e604`），并在部署记录中写明。
>
> **本次部署不使用外部环境定义**：部署本仓 CLI 时执行环境中不得设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`。部署前只做存在性检查 `test -z "${OPENLOGOS_EXTERNAL_ENVIRONMENTS+x}"`（退出码 0 即未设置；不输出任何变量的值，也不用 `env`、`printenv` 等列出全部变量），部署记录只写检查结论。检查不通过（该变量已被设置）时**停止本次部署并报告**，不得在当前 shell 中清除或改写该变量后继续——改变派发方提供的环境来源违反外部环境定义硬红线；由派发方（或用户）以未设置该变量的环境重新发起部署。test 环境的定义、门禁与回滚只按仓库登记表执行。

### 部署目标与授权边界

把外部环境定义（功能规格 §2.130、`spec/environments.md` §17，Team #34 第 1 项）与生成指令中的外部环境定义硬红线装进本机全局安装态。CLI 能力随全局包立即生效；硬红线随托管指令生成，各项目执行 `openlogos sync` 后才写入其 AGENTS.md / CLAUDE.md。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C01）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.50 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交；`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认合并后的规格、切片代码与验收报告都已提交、工作区干净。
   - 合并后的规格按本次 `openlogos merge` 给出的规格提交清单 `commit_paths` 以 `git add -f -- <清单>` 暂存；
   - 验收历史以 `git add -f -- logos/resources/verify/history/<本提案的记录>` 暂存；
   - 不执行无路径参数的 `git add -u` / `git add .`。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.49`；`npm view @miniidealab/openlogos@0.16.50 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.50`，一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。升版后再改随包文件时，执行 `cd cli && npm run build`，随包资产生成步骤会重建派生文件并重算清单。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.50]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：外部环境定义——环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 指向一份 JSON 文件，提供环境的身份、tier、health 与版本地址、密钥变量名；与仓库登记表按环境 id 合并（治理字段取外部、部署配置取仓库），全部读环境的命令按合并结果工作，不改写工作区文件；外部定义覆盖的环境不执行仓库门禁（由派发方把关）；`env list` / `env show`、部署账本与部署报告标明来源、文件摘要与目标指纹；外部定义非法时报 `ENV_EXTERNAL_INVALID` 或 `ENV_REGISTRY_INVALID` 并拒绝执行（#34）。
   - **Changed**：生成的 AI 指令新增硬红线「AI 不得设置或提供外部环境定义」。
   - **接入提示**：升级后在各项目执行 `openlogos sync`，更新 AGENTS.md / CLAUDE.md 中的硬红线。

### 部署前检查

部署前的 verify 负责提案级回归，脚本不跑测试。本仓已开启分层验收（简易档），升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`。`npm run build` 会执行随包资产生成步骤，之后工作区不应再有派生文件变化；若有，提交后再部署。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试（本提案用例 UT-S41-40～52、ST-S41-09～10、UT-S08-111～114 与主链路用例）。`plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS（部署前置第 1 条）。
- **全量回归**：需要发布级全量证据时，按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署、sync 与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.50`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`；
   - 本次账本记录不带 `environment_source` 等外部来源字段（本次未使用外部定义）。
2. **本仓 sync**：在主工作树执行一次 `openlogos sync`。预期读回：
   - 根 `CLAUDE.md`、`AGENTS.md` 的两档授权语义硬红线列表末尾多出外部环境定义硬红线，其余托管文字与托管段外内容不变；
   - `logos/spec/environments.md` 等受版本控制的同步副本与根 `spec/` 逐字节一致；
   - `.claude/settings.json` 与 `logos/logos.config.json` 不因 sync 改变；
   - 受版本控制的托管文件变化随部署记录一起提交，不 push。
3. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
4. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.50 外部环境定义安装态 smoke（SMOKE-core-464～465）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.50`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：
  1. 先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对；
  2. 再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装；
  3. 回退后在本仓执行 `openlogos sync`，恢复 0.16.49 生成的指令。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：部署账本只新增可选字段，既有记录照常读取。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不在本仓设置外部环境定义；不改本机的环境登记表；不改 RunLogos 与各宿主 guard。

### 追溯

- Team 需求：openlogos #34（第 1 项）。
- 规格依据：功能规格 §2.130；`spec/environments.md` §17；`spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目」；提案决策 C00～C08。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.50 外部环境定义安装态 smoke（SMOKE-core-464～465）」。

## OpenLogos 0.16.51 本机测试环境发布（branch-integrate）

> 本节引用「本机测试环境脚本部署（scripts/deploy-local.mjs）」通用方案，只写本次的差异：版本号、CHANGELOG、部署前检查与安装态 smoke。冻结、回滚制品、构建候选、试装、全局安装、复核与回执，一律按通用方案第三～七节执行，不在本节复写。
>
> **目标版本固定为 `0.16.51`**：这是本提案批准的交付版本。升版命令、CHANGELOG 标题、`--version` 断言与安装态 smoke 都以它为准；过程中不得自行改用其他版本号。
>
> **回滚身份的取值规则**：下文的 `0.16.50`、提交 `9874d288` 是**规划值**。三个回滚动作各有自己的事实来源，互不替代：
>
> | 回滚身份 | 事实来源 | 规划值 | 用途 |
> |---|---|---|---|
> | 源码回滚常量 `LOCAL_RELEASE_ROLLBACK_VERSION` | 既有升版脚本 `cli/scripts/bump-version.mjs` 产生，等于升版前的源码版本 | `0.16.50` | 源码内的候选 / 回滚常量对；不手改 |
> | 部署脚本失败后的回装 | 本次部署回执的 `previous_version` 与 `previous_entry_sha256` | 以回执为准 | 脚本自动回装后复核恢复结果 |
> | 成功落账后的显式回退 | 执行回退前读取 `openlogos env show test --format json` 的 `data.previous_ref` | 本次只部署一次、期间无其他部署时，为提交 `9874d288`（0.16.50） | `openlogos deploy --env test --rollback` 的目标 |
>
> 部署记录分列这三项的实际值，并写明各自与规划值是否一致。写提案时依据上一批部署记录（deploy eb322447）得到的 `test.current_ref` 为 `9874d2886156111cb7582500a5482c35c15c7019`，只是观测值。
>
> **同一提案部署多于一次时**：显式回退目标会变成本提案的上一次部署，不再是 0.16.50。此时要回到 0.16.50 须用版本通道指定提交（`openlogos deploy --env test --channel version --ref 9874d2886156111cb7582500a5482c35c15c7019`），并在部署记录中写明。
>
> **本次部署不使用外部环境定义**：沿用 0.16.50 方案的规定。部署前只做存在性检查 `test -z "${OPENLOGOS_EXTERNAL_ENVIRONMENTS+x}"`，部署记录只写检查结论；检查不通过时停止本次部署并报告，不得清除或改写该变量后继续。

### 部署目标与授权边界

把 `openlogos branch integrate`（功能规格 §2.131、`spec/branch-sync.md` §12，Team #34 第 2 项）装进本机全局安装态。本次不改生成指令，不需要各项目执行 `openlogos sync`。

部署参数：

- **目标环境**：`test`（登记表 `proposal_default_env: test`，提案决策 C01）。登记表中 `test.deploy` 为 `mode: script`、`script: scripts/deploy-local.mjs`。
- **入口**：提案通道执行 `openlogos deploy --env test --channel proposal`，部署请求 HEAD。由 CLI 追加部署报告、写 `DEPLOY_DONE` 并勾选 `[deploy]`；部署成功后**不再**另行执行 `openlogos deploy-done`。
- **授权**：部署、smoke 按本提案当时的授权模式执行（半自动下各自先经用户授权；`--auto` 下属 standing 授权）；`git push` 与 Team 需求确认完成另行询问。`test` 未配置 `promote_from` / `require_approval` / `require_release_pass`，未开启人工验收。
- **版本号边界**：0.16.51 只作本机全局版本，不进入 npm registry。本方案**不含** `npm publish`、dist-tag、`git tag`、GitHub Release、官网部署、prod 发布或 `git push`。

### 部署前置与版本

1. 本提案 delta 已 merge，`[code]` 切片已实现并提交；`openlogos verify` PASS。`openlogos env check` 无 error，`openlogos deploy --env test --dry-run` 通过。
2. **请求提交已提交**：部署前确认合并后的规格、切片代码与验收报告都已提交、工作区干净。
   - 合并后的规格按本次 `openlogos merge` 给出的规格提交清单 `commit_paths` 以 `git add -f -- <清单>` 暂存；
   - 验收历史以 `git add -f -- logos/resources/verify/history/<本提案的记录>` 暂存；
   - 不执行无路径参数的 `git add -u` / `git add .`。
3. **升版之前的检查**（在实现阶段、执行升版命令之前做）：`cli/package.json` 应为 `0.16.50`；`npm view @miniidealab/openlogos@0.16.51 version` 应返回 E404。任一不符：**停止，不升版**，也不自行改取其他版本号，交由用户决定并同步修订本节与安装态 smoke 中的版本号。
4. **升版**：检查通过后执行 `node cli/scripts/bump-version.mjs 0.16.51`，一次更新全部版本载体与候选 / 回滚常量并重算 `cli/asset-manifest.json`；**禁止手改**。升版后再改随包文件时，执行 `cd cli && npm run build`。
5. **CHANGELOG**：在 `## [Unreleased]` 之后新增 `## [0.16.51]` 条目，注明「本机全局发布（未发布到 npm）」：
   - **Added**：`openlogos branch integrate <ref>`——在版本分支上把已归档的提案分支合入当前分支：
     - 合并前检查来源分支（未归档提案、引入的已归档提案、`--expect-proposal` 名单、归档之后的未验收改动），不满足即以 `BRANCH_SOURCE_NOT_INTEGRABLE` 拒绝；
     - 生成文件按三方处置，两边都改时取当前分支；
     - 登记表逐条三方合并，计数器取较大者；
     - 剩余冲突以结构化结果给出，退出码 2；`--abort-on-conflict` 中止合并并保留原有标记（#34）。
   - **Changed**：`openlogos branch` 的用法提示列出 `integrate`；`branch sync`、`branch status` 行为不变。

### 部署前检查

部署前的 verify 负责提案级回归，脚本不跑测试。本仓已开启分层验收（简易档），升版后、部署前只做以下检查，不另行裸跑全量 `npm test`：

- **构建与制品**：`cd cli && npm run lint`（0 error）、`npx tsc --noEmit`、`npm run build`。`npm run build` 之后工作区不应再有派生文件变化；若有，提交后再部署。
- **提案测试**：交付前自测只运行 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 对应的测试（本提案用例 UT-S44-29～42、ST-S44-06～09 与主链路用例）。`plan.gate_block` 不为空时先按它修正提案。然后由 `openlogos verify` 给出提案级 PASS。
- **全量回归**：需要发布级全量证据时，按 verify 的授权规则另行运行 `openlogos verify --release`。test 环境未配置 `require_release_pass`，本次部署不以它为前置。

### 部署与部署后检查

1. 执行 `openlogos deploy --env test --channel proposal`，按通用方案第七节读回回执与账本：
   - 全局 `--version` 等于 `0.16.51`，且等于回执 `candidate_version` 与源码候选版本；
   - 入口 realpath 与 SHA-256 等于回执；
   - 记录候选 tarball 与回滚制品的路径与 SHA-256，以及回执的 `previous_version` 与 `previous_entry_sha256`；
   - 部署前后各读一次 `openlogos env show test` 的 `current_ref` / `previous_ref`；
   - 本次账本记录不带 `environment_source` 等外部来源字段。
2. **补部署报告**：部署后追加人写的「部署报告」小节并提交，然后再执行 smoke。
3. 执行 `openlogos smoke --env test`，覆盖：
   - 本次行为用例「OpenLogos 0.16.51 分支合入安装态 smoke（SMOKE-core-466～467）」；
   - 通用安装态用例「本机测试环境脚本部署安装态 smoke（SMOKE-core-268～271）」。

### 失败处置与回滚

处置按通用方案第五节，各动作使用上文「回滚身份的取值规则」中各自的事实来源：

- **部署前置或 dry-run 失败**：不执行部署，修正后重试，或回流实现。
- **脚本失败**：脚本自动回装回滚制品，按本次回执复核全局 `--version` 与入口 SHA-256 等于回执的 `previous_*`。
- **装入的版本不是 `0.16.51`**：视为部署不符合本方案，不执行 smoke 的通过判定，按下一条回到部署前的版本。
- **成功部署后要回退**：先读 `openlogos env show test --format json` 的 `data.previous_ref` 并核对，再执行 `openlogos deploy --env test --rollback`。视图值为 null 时命令以 `DEPLOY_ROLLBACK_TARGET_MISSING` 拒绝，不得改用手工回装。
- **成功落账后 smoke 失败**：停止后续完成流程，保留失败证据，回流修复；修复提交并重新 verify 通过后**必须重新部署再重跑 smoke**，重新部署须显式传 `--channel proposal`，部署记录写明这是第几次部署。
- 本次无数据迁移：不改任何既有文件格式，不新增配置项。

### 明确不做

- 不执行 `npm publish`、dist-tag、`git tag`、`gh release`、`git push`，不部署官网，不执行 prod 发布。
- 不在本仓执行 `openlogos branch integrate`、不创建或改动本仓分支；安装态 smoke 只在一次性仓库中操作。

### 追溯

- Team 需求：openlogos #34（第 2 项）。
- 规格依据：功能规格 §2.131；`spec/branch-sync.md` §12；`spec/cli-json-output.md`「`openlogos branch integrate --format json`」；提案决策 C01～C10。
- 安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.51 分支合入安装态 smoke（SMOKE-core-466～467）」。

## OpenLogos 0.16.52 公开发布（release-0-16-52）

> 本节是「本仓 prod 发布（release-gate-and-shared-coverage）」七步在 0.16.52 上的差异，未写到的步骤与失败处置一律按通用节执行。来源提案 release-0-16-52，决策 C01～C12。

### 部署目标、版本与授权

- **公开目标**：登记表 `prod`，包括 npm registry（`@miniidealab/openlogos` 的 `latest`）、GitHub Release 和 Cloudflare Pages 官网 `openlogos.ai`。官网文档与 `/releases` 随同一 tag 的 `.github/workflows/publish.yml` 部署。prod 为 agent 方式，写有 `require_release_pass: true`；未配置 `promote_from`、`require_approval` 与人工验收。无数据迁移。
- **本机目标**：npm 全局。从本地构建的 0.16.51 切换为 registry 上的 0.16.52（C11）。
- **版本固定为 0.16.52**（C01）。0.16.23～0.16.51 均只经 `openlogos deploy --env test` 装在本机全局，registry 均为 E404，不以原号公开，能力并入 0.16.52；既有本机部署记录照常保留。升版、CHANGELOG 章节、英文摘要键、tag、安装与 smoke 均以 0.16.52 为准。本节不自动前滚到其他版本号：确认 0.16.52 未发布而需要新版本时，由用户选定新版本号并修订本提案后重来（C10）。
- **回滚目标**：已公开的 0.16.22（prod 的 `current_ref` 为 `bca7fa49`）。
- **执行授权**（C10）：用户以 `openlogos next --auto` 启动 driver，即对下列动作构成 standing 授权：
  - merge、verify、`verify --release`；
  - 推送 master、推送 `v0.16.52` tag；
  - 在原 publish.yml run 中重试失败的 Windows 或分发 job；
  - smoke、archive 与最终 `git push`。

  下列事项须用户另行决定：
  - 档 D 的 npm dist-tag / deprecate；
  - 0.16.52 确认未发布后改用新版本；
  - 原 run 重试仍无法完成时的后续处置；
  - 0.16.52 已进入 registry 但 publish job 未成功时的后续处置（delta-r1 F3）。

  硬红线不在授权之列：`DEPLOY_RELEASE_UNVERIFIED` 只能靠该 SHA 上真实通过的 `verify --release` 满足，不改登记表、不换版本、不用 `deploy-done` 或 `--force-promote`。

### 发布前置与冻结事实

1. **发布制品已就绪**：本提案规格已合并，代码切片已完成，`openlogos verify` 通过。
   - 升版使用 `node cli/scripts/bump-version.mjs 0.16.52`，由生成器重算 asset manifest；核对 `cli/package.json`、lockfile 根包、插件 manifest、asset manifest 与本机候选常量均为 0.16.52。
   - CHANGELOG 的 `## [0.16.52]` 面向从 0.16.22 升级的用户，汇总 0.16.23～0.16.51 的 Added / Changed / Fixed，并给出升级提示，含各项目执行 `openlogos sync`，以及分层验收、发布级门禁、人工验收、验收环境要求的启用方式。0.16.23～0.16.51 的旧节只在首行补「内容并入 0.16.52」。
   - 官网中英文页面与侧边栏按提案补齐，新增 0.16.52 的英文摘要。
   - `scripts/release-gate.mjs tag` 已按 C12 受理提案通道未决记录，UT-S43-30 通过。
2. **补齐发布提交**：部署前确认规格、代码与验收报告都已提交、工作区干净。未提交时按「规格合并 → 代码 → 验收报告」的顺序补提交。取得发布 SHA（`git rev-parse HEAD`），此后到打 tag 为止不再改动工作区。
3. **冻结实际值**：在部署前重新读出并记录：
   - npm `dist-tags`：规划时 `latest=0.16.22`、`old=0.9.8`；
   - `@0.16.52` 的 registry 查询，应为 E404；网络或权限错误不视为 E404；
   - 远端 `v0.16.*` tag，`v0.16.52` 应不存在；
   - `origin/master` 与发布 SHA 的完整提交号及超前数；
   - 本机 `openlogos` 入口 realpath、npm 全局 prefix、`--version`（应为本地构建的 0.16.51）；
   - `openlogos env show prod --format json` 的 `current_ref`、`previous_ref` 与 `deploy_in_progress`（应为 null）。

   冻结值与规划不符时先核对原因；版本或 tag 已占用时停止。
4. **本机回滚制品**：把当前全局 0.16.51 打包为回滚制品，记录绝对路径与 SHA-256，供 C11 切换失败时回装。

### 推 tag 前四道门（C04、C06）

官网构建使用 Node.js `>=22.12.0`，具备 Python 3、`fonttools` 与 `brotli`。CLI 的 Linux 测试与打包使用 Node 20。

1. **门 ① 本地全绿**：
   - 在 `cli/` 执行 `npm run lint`、`npx tsc --noEmit`、`npm run build`；全量测试由第 2 道门和 `verify --release` 承担，本道门不另跑。
   - 在 `website/` 执行 `npm ci`、`npm run build`，确认中英文新页与侧边栏进入构建产物。
   - 执行 `node scripts/release-gate.mjs apply` 与 `preflight`，均须通过。
2. **门 ② Linux 干净克隆全量预演**：同一发布 SHA 供两个容器阶段使用。
   - **CLI 阶段**：使用 Docker `node:20`，安装 `sqlite3`、C 编译器、`python3` 与 `pytest`，以非 root 用户执行。先在容器内以该用户从本仓干净克隆并检出发布 SHA，再在仓库根执行 `node scripts/check-pytest-available.mjs`，确认 pytest 可由该用户执行（proposal-r2 F4）。成功后进入 `cli/`，按 publish.yml 顺序运行 `npm ci` → 全量 `npm test` → `npm run build` → CLI、插件、CHANGELOG 版本一致性校验与 Release 正文提取 → `npm pack`，另执行 `npm run lint` 与 `npx tsc --noEmit`。包内核对：
     - `dist/**/*.js` 均有对应 `cli/src/**/*.ts`，asset manifest 自洽；
     - 包含 `dist/commands/layered.js`、`dist/commands/select-tests.js`、`dist/commands/accept.js`、`dist/commands/verify-release.js` 与 `dist/lib/branch-integrate.js`；
     - Release 正文含「从 0.16.22 升级」指引，且没有「未发布到 npm」。
   - **官网阶段**：使用 Docker `node:22.12.0` 并装齐官网构建依赖，在 `website/` 执行 `npm ci` 与 `npm run build`。预演时 0.16.52 尚未发布，公网 latest 的核对由正式工作流执行。
   - **留存证据**：两个镜像摘要、执行 uid、提交号、工具版本（含 python3 与 pytest）、各步退出码、全量测试与 skip 摘要、包内容与 SHA-256。
   - **停止条件**：缺工具、pytest 探测失败、全量测试失败、包内容不符或官网构建失败，均停止推送。
3. **门 ③ master 快进与 CI**：确认 `origin/master` 是发布 SHA 的祖先，把本地 master 快进到发布 SHA 并推送 master。记录同一提交的 GitHub CI run ID，以及 `Lint & Test`、`Windows regression` 的结论；两者均为 success 才能打 tag。远端已推进且无法快进时停止，保留远端现状。
4. **门 ④ 发布凭据**：以 `miniidealab` 身份执行 `gh secret list`，只检查 `NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 的存在性；缺任一项停止。

### 发布级验收、过门与打 tag（C05、C12）

1. **发布级验收**：在发布 SHA、工作区干净时执行 `openlogos verify --release`，须 Gate PASS，记录 JSON 输出中的运行 ID。可与门 ③ 并行。失败时修复后重新提交、重新取得 SHA，从门 ① 重来，不复用旧 SHA 的结论。
2. **过门**：唯一活跃提案为 `release-0-16-52`、处于 ready-to-deploy、HEAD 为发布 SHA 时，执行 `openlogos deploy --env prod`（提案通道）。核对：
   - `data.status=awaiting-agent`、`data.channel=proposal`；
   - 未决记录的 `slug=release-0-16-52`、`mode=agent`、`ref_requested` 等于发布 SHA、`release_run_id` 等于第 1 步的运行 ID。

   `DEPLOY_RELEASE_UNVERIFIED` 时回到第 1 步。
3. **打 tag**：执行 `node scripts/release-gate.mjs tag --commit <发布 SHA> --tag v0.16.52`，读回 tag 类型为注释 tag、指向发布 SHA、说明中嵌入第 1 步的运行记录。
4. **推送 tag**：`git push origin v0.16.52`，不可逆。

### 发布监视与失败处置（C02、C06）

监视 `v0.16.52` 触发的 publish.yml run，记录 run ID、提交与各 job 结论。流程依次为：

1. `check-tag`、`npm ci`、`npm test`、构建与版本校验；
2. `npm publish --provenance`；
3. 冻结制品后的 Windows 双源就绪检查（windows-latest）；
4. 分发：GitHub Release，生成官网发布数据，并在上传前校验官网 latest。

**成功判据**：同一 run 中 publish、windows-latest 与分发三个 job 全部 success。允许在该 run 内重试失败的 job，复用冻结制品，不重新 `npm publish`。本机补做的官网上传或 Release 不作为成功证据。

失败时，先按 registry 对 0.16.52 的实际查询结果判定现场；网络或权限错误时暂停，直到得到可判定结果。

| 分支 | 触发 | 处置 |
|---|---|---|
| 确认未发布 | publish job 失败，且权威查询确认 registry 中没有 0.16.52。包括 `check-tag`、`npm ci`、`npm test`、构建、版本校验等发布命令之前的步骤失败，也包括 `npm publish` 命令本身失败（如 registry 拒绝）（delta-r1 F3） | 执行 `openlogos deploy --env prod --complete <deploy_id> --result failed` 结束本次部署。保留 `v0.16.52` tag、失败 run 与证据，不删除、不复用。停下，等用户选定新版本号并修订本提案（C10），不自动推下一个 tag。 |
| 已发布、publish job 未成功 | 权威查询确认 registry 已有 0.16.52，但 publish job 未成功（如 registry 已接受包、客户端未收到成功响应），windows-latest 与分发因 `needs` 被跳过 | 不结束本次部署，保留未决记录、`v0.16.52` tag 与冻结制品；不重跑 publish job，也不自动重跑整个 run（会再次提交同一版本）。停下，交由用户决定后续处置（C10），不在本机补做 Release 或官网（delta-r1 F3）。 |
| 已发布、下游失败 | publish job 成功，npm 已有 0.16.52，Windows 双源就绪检查或分发失败 | 不结束本次部署，未决记录保持占用 prod。保留原 tag、SHA 与冻结制品，按「公开 tag 发布的 Windows 公网升级就绪门」的「制品交接和恢复」，在原 run 中重试失败的 job。不在本机执行 `release-gate.mjs deploy-website`、`wrangler pages deploy` 或手工补建 Release。全部成功后，以同一 `deploy_id` 继续「发布后同步」。重试仍无法完成时，未决记录保持占用，交由人决定。 |
| 结果未知 | 无法判定 registry 是否已有 0.16.52 | 不结束部署、不开新版本，未决记录保持占用。按既有 registry 与来源证明核验流程确认状态后，归入上面三种之一。 |

### 回滚（档 D）

公开发布后发现严重缺陷时，经用户另行确认才执行：

- npm 侧：把 `latest` 回指 0.16.22，并 deprecate 0.16.52。
- GitHub：撤销 `v0.16.52` Release 的 latest 状态，并复核当前版本。
- 本机：凭冻结的 SHA-256 校验 0.16.51 回滚制品，用绝对路径回装；如需回到公网版本，从 registry 安装 0.16.22。

已发布的版本与 tag 保留，修复另走新版本。仅官网文档有误时以新版本修复前滚，npm 指针保留。

### 发布后同步、记账与本机切换（C11）

1. **同步官网发布数据**：公网制品核对通过后，在 `website/` 执行 `npm run generate:releases -- --strict`，校验 `website/src/data/releases.json` 的 `latestVersion` 为 0.16.52 并提交。registry 传播未完成时等同步后重新生成。
2. **写部署记录**：在 `logos/resources/verify/deployment-report.md` 追加标题含 `release-0-16-52` 的一节。
   - 节首两行依次为 `public_release_version: 0.16.52`、`public_release_commit: <发布 SHA>`。
   - 正文记录：冻结值、0.16.51 回滚制品 SHA-256、四道门证据、`verify --release` 运行 ID、`deploy_id` 与未决记录核对、tag 说明摘要、publish.yml run 与各 job 结论（含重试），以及 registry tarball SHA-256 与 Release、官网证据。
3. **记账**：执行 `openlogos deploy --env prod --complete <deploy_id> --result done`，核对账本 done 记录的 `ref` 与 `release_run_id`，以及 `release-0-16-52` 目录下的 `DEPLOY_DONE`。
4. **本机全局切换**：从 registry 执行 `npm install -g @miniidealab/openlogos@0.16.52`。
   - 新 shell 确认入口 realpath 在全局安装包内、`--version` 为 0.16.52、包内 asset manifest 自洽并与 registry tarball 同源。
   - 比较随包 guard 模板 `claude-plugin-template/bin/guard-check` 与本仓托管副本 `.claude/openlogos/bin/guard-check` 的 SHA-256；不同则按既有同步机制执行 `openlogos sync` 并读回复核。
   - 安装或身份校验失败时，用绝对路径回装 0.16.51 回滚制品。
   - 此次切换使用 registry 字节，test 环境账本不追加记录，部署记录写明实际 `test.current_ref` 与原因。
5. **执行 smoke**：在提案上下文中执行 `openlogos smoke --env prod`。本次要求的用例（SMOKE-core-468 起及复用用例）全部通过，才认定 smoke 完成。

### 验收历史与提交

- 本仓 `.gitignore` 排除 `logos/resources/*`。验收历史只以 `git add -f -- <具体文件>` 纳入本提案自己产生的记录：
  - 提案级 verify、`verify --release`、smoke 各自写出的记录，运行 ID 取自各自 JSON 输出；
  - 逐个核对记录的 `slug` 为 `release-0-16-52`，或 `commit.head` 为发布 SHA。
- 不对 `logos/resources/verify/history/` 整目录暂存，其中可能存在其他提案未跟踪的本机记录。
- `verify --release` 的记录随发布后的证据提交，不改发布 SHA；注释 tag 使用 `release-gate.mjs` 读取的原始记录。
- 部署报告、`releases.json` 与发布后证据在打 tag 之后另行提交。归档后，master 再快进到归档提交并推送。

### 追溯

- 来源提案 `release-0-16-52`，决策 C01～C12。
- 复用：
  - 「本仓 prod 发布（release-gate-and-shared-coverage）」（本提案修改其第 1、4、5、7 步，按 C12 加入提案通道）；
  - 「公开 tag 发布的 Windows 公网升级就绪门」；
  - 「OpenLogos 0.16.21 公开发布方案（npm / GitHub Release / 官网，含官网文档补齐）」的四道门。
- smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.52 公开发布 smoke（SMOKE-core-468～474）」及其复用用例。
- 测试：`core-S43-test-cases.md`「S43 发布提案内经提案通道打 tag 测试（release-0-16-52）」UT-S43-30。

## Antigravity 与 Pi 的本机测试环境部署（antigravity-pi-adapters）

### 目标与准备

按本方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」执行。仅面向 test 的本机 npm 全局安装态，候选 0.17.0，规划源码基线 0.16.52。不发布 npm、推送提交或标签、更新官网、登录客户端或改写环境登记表。变更方案与实施授权分开。

1. 实现阶段使用现有升版脚本同步 CLI、锁文件、插件及相关版本常量，更新 CHANGELOG，注明两款宿主的选择方式、同步要求、项目授信与守卫限制。由生成器更新资产清单。核对实际打包内容含两端入口、公共运行文件和技能依赖，支持从安装态独立部署，缺件即失败。
2. 核对 S01、S08、S09、S11、S13、S14、S16、S20、S40 对应新增用例及主链路结果。按本仓分层范围执行，保留版本和资产校验。落实原方案要求的已提交版本、提案级验收通过、环境检查和部署预检。对话中的方案批准不构成部署授权。
3. 获得授权后通过 `openlogos deploy --env test` 部署当前提案提交。由脚本在隔离工作树构建、打包、试装及全局安装。执行前冻结实际旧入口、旧版本、摘要和回滚包，执行后记录部署 ID、请求提交、制品摘要、实际版本、入口与回执。校验不符不得宣告成功。

### 项目刷新和证据

按需对已选择新端的存量项目执行 sync，使用未配置新端的对照项目保留既有行为。不为本仓或其他用户项目自动追加宿主。提示用户在自己审查资产后重开会话。测试全部使用一次性项目，先保留用户文件快照，禁止在真实工作区试写。

独立获得冒烟授权后由 `openlogos smoke --env test` 调用 scripts/run-smoke.js。沿用 SMOKE-core-268 至 SMOKE-core-271 的通用检查，本次另按 SMOKE-core-475、SMOKE-core-476 验证安装态。保留本次部署关联的结果与失败原因。SMOKE-core-477、SMOKE-core-478 为各自客户端的人工实测。test 未开启人工验收，按现有机制累积到下一次开启的环境。不能由自动化结果授予真实客户端能力。

### 回滚

安装失败由脚本按回执恢复实际旧包，复核版本与入口摘要。部署成功后若需回退，另行取得授权，先核对 test 的 previous_ref 与实际回退目标，再按通用方案执行 `openlogos deploy --env test --rollback`。规划时 current_ref 为 `d10eafbd4e143bcd06b7ee59ca4bca96a17f5e7c`，不能据此写死实际回退版本。

全局回退后另行处理已更新项目。停止依赖新端的派活，依据更新前快照只恢复本次写入且未再改动的文件、注册项及工具选择，保留第三方内容和后续修改。旧版无法识别新工具标识时先恢复旧配置，再用旧版核对。重开会话并重新检查，保留失败证据，禁止把旧会话状态用于回退后的版本。

## change-writer 参照对齐提示的本机测试环境部署（0.17.1，change-writer-reference-alignment）

### 目标与准备

按本方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」执行。仅面向 `test` 的本机 npm 全局安装态，候选版本 `0.17.1`，规划源码基线 `0.17.0`。不发布 npm、不推送提交或标签、不发布 GitHub Release、不更新官网、不改写 `logos/environments.yaml`。方案批准与部署/冒烟授权分开。

1. 实现阶段先合并规格，运行 `cd cli && npm run build` 自动由 `skills/change-writer/SKILL.en.md` 重建 `plugin/skills/change-writer/SKILL.md` 与 `cli/asset-manifest.json`；使用 `node cli/scripts/bump-version.mjs 0.17.1` 同步 CLI、锁文件、插件与版本常量，并在 `CHANGELOG.md` 新增 `0.17.1` 条目说明 `change-writer`「最小实现论证」新增参照对齐提示。
2. 验收阶段核对 `UT-S09-605` 及 S09 受影响场景与主链路结果，按本仓分层范围运行 `openlogos verify`（含资产清单预检），确认提案级验收 PASS 且工作区已提交。
3. 获得明确授权后执行 `openlogos deploy --env test`，由 `scripts/deploy-local.mjs` 在隔离 worktree 构建、打包、试装并全局安装 `@miniidealab/openlogos@0.17.1`，冻结部署前实际旧包与回滚制品，并记录部署 ID、请求提交、制品摘要、实际版本、入口路径与回执。校验不符不得宣告成功。

### 冒烟验证与证据

独立获得冒烟授权后执行 `openlogos smoke --env test`，由 `scripts/run-smoke.js` 自动发现并运行 `scripts/smoke-change-writer-reference-alignment-0-17-1.mjs`（不修改 `scripts/run-smoke.js`），执行 `SMOKE-core-479` 验证全局 `0.17.1` 包内双语/插件技能与隔离临时 Codex 项目的首次分发及 `sync` 恢复，同时沿用既有通用安装态检查。本提案不引入人工冒烟用例。

### 回滚

安装失败由脚本按回执自动恢复实际旧包并复核版本与入口摘要。部署成功后若需回退，另行取得授权，先核对 `test` 的 `previous_ref` 与实际回退目标，再执行 `openlogos deploy --env test --rollback`。规划时 `test.current_ref` 为 `4721dc1b0d6f3242a0a5c58f36558a9494e92976`（0.17.0），回滚时以实际回执中的 `previous_ref` 为准，不写死版本。

## 本仓 logos-project.yaml 修复的本机测试环境部署（fix-project-yaml-counters-and-index）

### 目标与准备

按本方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」与 D16 默认部署策略执行。本次变更仅修复本仓 `logos/logos-project.yaml` 元数据（Team #37、#41）并补齐静态单测 `UT-S18-13`，不改动随包 CLI 代码与技能资产，保持候选版本 `0.17.1` 不升版；不发布 npm、不打 tag、不更新官网。

1. 合并规格并完成 `logos/logos-project.yaml` 修复与 `UT-S18-13` 实现后，执行提案级 `openlogos verify` 确认 PASS 并提交工作区。
2. 经授权执行 `openlogos deploy --env test`，复用 `scripts/deploy-local.mjs` 在当前提案提交的隔离 worktree 中构建、试装并全局安装 `0.17.1`，写入回执与 `DEPLOY_DONE`。
3. 经授权执行 `openlogos smoke --env test`，复用 `scripts/run-smoke.js` 与既有通用安装态冒烟用例完成验收（不新增专用 smoke 用例）。

### 回滚

安装失败由脚本自动恢复部署前全局包；部署成功后需回退时，核对 `test` 的 `previous_ref` 后执行 `openlogos deploy --env test --rollback`。

## 冒烟用例按目标环境列筛选的本机测试环境部署（0.17.2，smoke-filter-by-target-env）

### 目标与准备

按本方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」执行。仅面向 `test` 的本机 npm 全局安装态，候选版本 `0.17.2`，规划源码基线 `0.17.1`。不发布 npm、不推送标签、不发布 GitHub Release、不更新官网、不改写 `logos/environments.yaml`。

1. 实现阶段合并规格后完成 `smoke-coverage.ts`、`smoke-scope.ts`、`smoke.ts` 与 `cli/test/s19-smoke-target-env-filter.test.ts` 实现，新增自动发现冒烟脚本 `scripts/smoke-filter-by-target-env-0-17-2.mjs`；使用 `node cli/scripts/bump-version.mjs 0.17.2` 同步版本并更新 `CHANGELOG.md`，运行 `cd cli && npm run build` 刷新构建产物与资产清单。
2. 执行提案级 `openlogos verify` 确认 `UT-S19-138`～`143`、`ST-S19-42`～`44` 与主链路全部 PASS 且工作区已提交。
3. 经授权执行 `openlogos deploy --env test`，由 `scripts/deploy-local.mjs` 在隔离 worktree 构建、打包、试装并全局安装 `@miniidealab/openlogos@0.17.2`，复核入口与版本号并写回执与 `DEPLOY_DONE`。

### 冒烟验证与证据

经授权执行 `openlogos smoke --env test`，由 `scripts/run-smoke.js` 自动发现并执行 `scripts/smoke-filter-by-target-env-0-17-2.mjs` 覆盖 `SMOKE-core-480`，同时沿用既有通用安装态检查。本提案不引入人工冒烟用例。

### 回滚

安装失败由脚本自动恢复部署前全局包；部署成功后需回退时，核对 `test` 的 `previous_ref` 后执行 `openlogos deploy --env test --rollback`。

## Antigravity / Pi 宿主守卫状态语义与多宿主配置的本机测试环境部署（0.17.3，host-guard-status-and-multi-host）

### 目标与准备

按本方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」执行。仅面向 `test` 的本机 npm 全局安装态，候选版本 `0.17.3`，规划源码基线 `0.17.2`。不发布 npm、不推送标签、不发布 GitHub Release、不更新官网、不改写 `logos/environments.yaml`。

1. 实现阶段合并规格后完成 `host-guard-status.ts`、`host-templates/antigravity.cjs`、`host-templates/openlogos.ts`、`ai-tool-adapter.ts`、`index.ts`、`init.ts`、`adopt.ts` 及单测/场景测试，新增自动发现冒烟脚本 `scripts/smoke-host-guard-status-0-17-3.mjs`；使用 `node cli/scripts/bump-version.mjs 0.17.3` 同步版本并更新 `CHANGELOG.md`，运行 `cd cli && npm run build` 刷新构建产物与 `cli/asset-manifest.json`。
2. 执行提案级 `openlogos verify` 确认 `UT-S11-125`、`UT-S11-126`、`ST-S11-123`、`UT-S01-153`、`ST-S01-152` 与主链路全部 PASS 且工作区已提交。
3. 经授权执行 `openlogos deploy --env test`，由 `scripts/deploy-local.mjs` 在隔离 worktree 构建、打包、试装并全局安装 `@miniidealab/openlogos@0.17.3`，复核入口与版本号并写回执与 `DEPLOY_DONE`。

### 冒烟验证与证据

经授权执行 `openlogos smoke --env test`，由 `scripts/run-smoke.js` 自动发现并执行 `scripts/smoke-host-guard-status-0-17-3.mjs` 覆盖 `SMOKE-core-481`，同时沿用既有通用安装态检查。本提案不引入人工冒烟用例。

### 回滚

安装失败由脚本自动恢复部署前全局包；部署成功后需回退时，核对 `test` 的 `previous_ref` 后执行 `openlogos deploy --env test --rollback`。
