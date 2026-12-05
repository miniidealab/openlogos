# 变更提案：bundle-assets-and-decision-sync

> module: core | created: 2026-12-04
> 来源需求：openlogos #31 v0；openlogos #32 v0

## 变更原因
来源：Team 需求池 openlogos #31、#32。两条都是「流程该同步更新的产物没跟上，到很后面才暴露」。

**#31 随包资产不自动更新**：
- 升版脚本 `cli/scripts/bump-version.mjs` 只在升版那一刻重算 `cli/asset-manifest.json`。之后再改随包文件（`cli/src/i18n.ts` 编译出的 `dist/i18n.js`、`plugin/bin/guard-check` 等），清单哈希就过期，要到验收时才以「asset hash 不匹配」失败。default-deploy-env-and-spec-debt 与 guard-readonly-registry-access 两个提案中共出现 4 次，每次都要手工 `npm run build && node cli/scripts/build-asset-manifest.mjs`。
- 插件技能副本 `plugin/skills/*/SKILL.md` 由 `scripts/build-plugin-skills.sh` 手工生成。用该脚本试跑并与仓库现状对比：8 个副本早已与源技能不一致（change-writer、code-implementor、merge-executor、prd-writer、product-designer、scenario-architect、test-writer、ui-ux-pro-max，部分停在 0.9.x），brownfield-adopter、slice-planner 两个技能没有副本。现有测试 UT-S42-17 只校验 deployment-designer、deployment-executor 两个。Claude 插件用户拿到的是这些旧副本。

**#32 决策计数器与合并产物未入库**：
- `logos/logos-project.yaml` 的 `decision_counter.next_id` 为 13，但已有 D13～D16 四份决策记录。`openlogos merge` 把 `deltas/decisions/` 当普通类别直写到 `logos/resources/decisions/`，不更新计数器；`cli/src/lib/decision-record.ts` 的取号与持久化原语在正常流程中没有调用方。
- `.gitignore` 的 `/logos/resources/*` 排除整个规格目录，合并新写出的文件不会自动入库，已有文件靠 `git add -u` 才随提交更新。核对 `git ls-files -o -i`：除需求原文的 D03、D05、D13、D14 四份决策记录外，S41～S46 六份场景文档（环境登记表、部署、晋级审批、分支同步、企业知识、人工验收）也从未进入版本库，远端仓库看不到。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 生成器复用：插件技能副本沿用 `scripts/build-plugin-skills.sh`，随包清单沿用 `cli/scripts/build-asset-manifest.mjs`，不新写第二套生成逻辑；只改为由 `npm run build` 自动调用。
  - 计数器写回复用 `cli/src/lib/decision-record.ts` 既有的 YAML 原地持久化函数（`decision_counter` 块原地更新 / 插入），不新造 YAML 写法。
  - 规格提交清单从本次合并实际落盘的结果派生（proposal-r1 F1）：合并写出的目标、增量修正撤回时写回的目标（`amend.targets_restored`）、已采用的漂移、实际变化的 `logos/logos-project.yaml`（资源索引或计数器）、已成功落盘的原型产物；不另行扫描工作区，也不改既有 JSON `targets` 字段的语义。
  - 计数器并入既有合并事务（proposal-r1 F2）：直接合并已在准备阶段生成 `logos/logos-project.yaml` 的新字节（资源索引）并与 `SPEC_MERGED` 同批原子落盘，计数器在同一份字节里一并算好，不另写一次 YAML。
  - 随包清单生成器沿用 `cli/scripts/build-asset-manifest.mjs`，增加显式的输入来源参数（proposal-r1 F4），不新写第二套生成器。
- 为什么不能更小：
  - 只修 #31 的清单、不管插件副本：UT-S42-17 那次失败正是插件副本没重建，两者在同一个构建步骤里，拆开修还会再踩。
  - 只给决策记录加入库、不管其他合并目标：S41～S46 场景文档是同一个根因（新文件被忽略），按用户决定一并处理。
- 本提案主动砍掉的：
  - 不改 `.gitignore`（`/logos/resources/*` 的排除另有用途：参考资料、验收产物不应入库），改为合并后按合并目标强制入库。
  - 不给通用的 `openlogos verify` 加「随包资产一致性」预检：随包清单只存在于 OpenLogos 自身仓库，放进通用 verify 不合适；由构建自动重建解决。
  - 不把 `applyDecisionRecords` 的完整事务（journal、取号重排）接入 CLI merge：本次只修计数器不随决策记录前移的问题，取号仍按既有约定由 delta 文件名给出。
  - 不改 merge-executor 技能的决策记录事务描述，只在 CLI merge 中补计数器写回。

## 变更类型
设计级 + 代码级（构建脚本、`openlogos merge` 输出与计数器写回、AI 指令文件模板中的规格提交说明；一次性补齐随包副本与未入库文件）

## 变更范围
- 影响的需求文档：无
- 影响的功能规格：`core-01-feature-specs.md` — 新增一节「随包资产自动重建与合并产物入库（bundle-assets-and-decision-sync）」
- 影响的业务场景：`core-S09-change-lifecycle.md` — 合并后的规格提交（按合并目标清单强制入库）与决策计数器前移（EX 编号自 EX-9.88 起）
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：
  - `spec/cli-json-output.md`「openlogos merge 直接合并输出合同」— 成功输出新增合并目标清单字段（只增不减）；
  - `spec/change-management.md` 第 189 行流程图与第 835 行「merge 完成后照常由 AI 自动 commit 规格文档」— 写明按合并目标清单强制入库（被忽略的新文件也要入库），并与生成的 AI 指令文件第 5 步同口径
- 影响的测试规格：`core-S08-test-cases.md`（构建后插件技能副本与随包清单一致，覆盖全部技能）、`core-S09-test-cases.md`（合并输出合并目标清单、计数器随决策记录前移）、安装态 smoke
- 影响的部署方案：`core-01-deployment-plan.md` — 新增 0.16.47 本机测试环境发布
- 影响的代码：`cli/scripts/build-bundled-assets.mjs`（新增，开发构建与测试编译共用的随包资产生成步骤）、`cli/package.json`（`build` 脚本接入该步骤；prepack 改为对包内副本校验）、`cli/test/global-setup.ts`（测试编译后接入同一步骤）、`cli/scripts/test-with-assets-check.mjs`（新增：在 Node 内设置资产校验模式后启动 vitest，供跨 shell 的验收预跑入口调用）、`cli/package.json` 的 `test:windows`（登记 UT-S08-110 所在测试文件）、`scripts/repo-release-policy.json`（入库的验收预跑命令改为 `cd cli && node scripts/test-with-assets-check.mjs`，新增 `legacy_pre_run_command`）、`scripts/release-gate.mjs`（apply 把恰为旧默认值的本机测试入口迁移为新命令）、`cli/test/s43-release-entries.test.ts`（UT-S43-25 的期望随声明更新）；本机 `logos/logos.config.json` 经 apply 迁移，不直接手改、`cli/scripts/build-asset-manifest.mjs`（显式输入来源参数；脚本目录定位改为 Node.js 18 可用写法）、`cli/scripts/bump-version.mjs`（调用生成器时传 `--source repo`；同版本重试仍重算清单）、`scripts/build-plugin-skills.sh`（如需支持从 cli 目录调用）、`cli/src/lib/merge-direct.ts`（计数器并入准备阶段的项目元数据字节）、`cli/src/commands/merge.ts`、`cli/src/lib/merge-direct.ts`、`cli/src/lib/merge-amend.ts`（规格提交清单输出，并随 SPEC_MERGED 持久化；already-merged 时取回）、`cli/src/commands/init.ts`（中英文指令模板第 5 步）、`cli/test/s42-agent-deploy.test.ts`（UT-S42-17 范围）；一次性重建 `plugin/skills/` 全部副本并重算清单；一次性把 `decision_counter.next_id` 写回 17，并把 D03、D05、D13、D14 与 S41～S46 场景文档强制入库；升版与 CHANGELOG；安装态 smoke runner

## 部署影响
- 是否需要部署：是
- 部署原因：`openlogos merge` 的输出、计数器写回与指令模板随全局包分发，只有升版安装并 sync 后才在本仓与其他项目生效；插件技能副本随包发布给 Claude 插件用户。本仓登记表配置了提案默认环境 test，按 D16 默认部署
- 影响环境：test
- 是否涉及数据迁移：否（计数器写回只升不降，在合并时自愈；本仓 13→17 的一次性写回随代码提交）
- 是否需要回滚预案：是（`openlogos deploy --env test --rollback` 回到部署前 `previous_ref`）
- 是否需要 smoke：是

## UI/UX 变更声明

```yaml
ui_impact: false            # 本次是否触及界面（GUI 项目才有意义）
design_system_mode: generated   # generated | fallback（fallback 时须填 design_system_fallback_reason）
design_system_fallback_reason: ""
pages: []                   # 每项 {id, prototype: core-NN-<slug>.html, description}
```

## 决策澄清

```yaml
schema: openlogos/clarification@1
mode: adaptive
status: complete
impacts:
  data:
    status: none
    reason: "决策计数器只升不降（取当前值与已落盘最大编号 + 1 的较大者），不改任何已落盘文档内容"
  compatibility:
    status: none
    reason: "merge 的 JSON 输出只新增字段；指令模板第 5 步只补充入库方法，sync 后各项目的 AGENTS.md / CLAUDE.md 文案随之更新，流程不变"
  security_privacy:
    status: none
    reason: "强制入库只针对本次合并写出的规格目标，不改 .gitignore、不纳入参考资料与验收产物"
  public_release:
    status: none
    reason: "只部署到本机 test，不 npm publish、不打 tag"
  external_commitment:
    status: none
    reason: "不改命令参数与退出码"
decisions:
  - id: C01
    category: compatibility
    source: user
    choice: "#31 全部重建并纳入校验：构建时按生成脚本重建全部插件技能副本并重算随包清单；本次一次性补齐 8 个过期副本与 brownfield-adopter、slice-planner 两个缺失副本；测试改为校验全部副本"
    reason: "用户 2026-12-04 选择「全部重建并纳入校验」"
  - id: C02
    category: data
    source: user
    choice: "#32 所有合并目标都入库：合并后的规格提交按 SPEC_MERGED 记录的全部合并目标强制入库（不只决策记录）；一次性补齐 D03、D05、D13、D14 与 S41～S46 六份场景文档；决策计数器随决策记录前移"
    reason: "用户 2026-12-04 选择「所有合并目标都入库」"
  - id: C03
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），按通用方案 scripts/deploy-local.mjs 本机全局安装 0.16.47；回滚以部署后 data.previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "env show test：当前版本 4d366ae7（0.16.46）非 null，deploy.mode=script；smoke 有默认 dispatcher；四项均有已合并依据"
unresolved: []
defaults:
  - id: C04
    category: architecture
    choice: "新增 cli/scripts/build-bundled-assets.mjs 作为唯一的随包资产生成步骤：依次执行插件技能生成脚本 scripts/build-plugin-skills.sh 与随包清单生成脚本（来源固定为仓库源与本次编译结果，见 C07）。开发构建 npm run build 与测试编译 cli/test/global-setup.ts 在 tsc 之后都调用它（proposal-r1 F3：本仓 verify 的 pre_run_command 与 CI 都走 npm test，只改 build 覆盖不到）。两种模式：写入模式（本地开发默认）直接覆盖派生文件；校验模式（环境变量 CI 存在，或在 openlogos verify 的沙箱中运行）只比对、不写入，派生文件与生成结果不一致时以非零退出并列出不一致的文件与修复命令，避免 CI 或验收沙箱自动改好副本后掩盖漏提交"
    reason: "#31 两次失败都发生在「改了随包文件但没重跑生成器」；挂在本地实际使用的两个编译入口上就不会漏，校验模式保证漏提交不会被自动掩盖"
  - id: C05
    category: compatibility
    choice: "openlogos merge 成功时，文本输出与 --format json 新增「规格提交清单」（JSON 字段 commit_paths，既有 targets 字段语义不变），从本次合并实际落盘的结果派生：合并写出的目标；增量修正撤回时写回原状的目标（amend.targets_restored）；已采用的漂移目标；内容实际变化的 logos/logos-project.yaml（资源索引或计数器任一变化）；已成功落盘的原型产物。同时给出一条可直接执行的 git add -f -- <清单> 提示。规格提交清单随合并结果持久化（proposal-r2 F1）：首次合并写入 SPEC_MERGED 的 commit_paths，增量修正写入该次 amendments 记录，与合并结果在同一原子批次落盘。already-merged 重试时，既有 targets 仍为空（重试语义不变），commit_paths 取最近一次成功合并持久化的清单，使「合并已落盘、调用方尚未暂存」后中断的情形可以通过重试取回清单；清单中某个文件的当前内容与合并记录的 after 摘要不一致时，逐项给出「该文件在合并后已被编辑，请核对合并版本」的提示，不改变清单本身。spec/change-management.md 与生成的 AI 指令文件第 5 步写明「merge 完成后按规格提交清单强制入库并提交规格文档」"
    reason: "proposal-r1 F1：只取合并后的基线会漏掉撤回写回、只改索引的元数据和原型产物；清单从合并结果派生、不另行扫描。proposal-r2 F1：落盘后、暂存前中断时，重试必须能取回同一份清单，否则被忽略的新规格会漏提交"
  - id: C06
    category: data
    choice: "决策计数器在合并准备阶段计算，并入既有原子批次：merge-direct 生成 logos/logos-project.yaml 新字节时，按「合并后将落盘的决策记录集合」（已落盘 + 本次 deltas/decisions 写出）算出 next_id = max(当前值, 最大 DXX + 1)，与资源索引合成同一份字节，随 SPEC_MERGED 同批原子落盘；不在批次提交后另写 YAML，不接入 decision-record 的 journal。本次没有决策 delta 时同样对齐：计数器落后于已落盘最大编号时随该次合并一并前移，不落后时 YAML 不因计数器变化。只升不降。本仓一次性写回 17（D16 + 1），随代码提交"
    reason: "proposal-r1 F2：先提交批次再写计数器，中断后会出现 SPEC_MERGED 已在而计数器仍旧，重试又因 already-merged 提前返回；并入同一批次后两者同时成立或同时不成立"
  - id: C07
    category: architecture
    choice: "build-asset-manifest.mjs 增加显式输入来源：--source repo（开发构建与测试编译使用）只读仓库源文件与本次编译结果，忽略 cli/claude-plugin-template 等打包暂存目录；--source package（prepack 在复制资产之后使用）只读包内暂存副本并校验。未传参数时报错退出，不再按「包内副本存在就优先」隐式选择。全部调用方随之迁移（proposal-r2 F4）：npm run build 与测试编译经 build-bundled-assets.mjs 传 --source repo；prepack 传 --source package；cli/scripts/bump-version.mjs 升版时显式传 --source repo。升版脚本的同版本重试保持版本载体零改写，但仍以 --source repo 重算一次清单（生成器本身幂等），使上次在「版本已写、摘要未重算」处中断的状态可以由重试纠正"
    reason: "proposal-r1 F4：打包中断留下的暂存副本会被普通构建优先读取，清单对旧字节求哈希且重跑也纠正不了。proposal-r2 F4：参数改为必填后，升版脚本第 101 行的无参数调用会失败，同版本重试又在第 53、83 行提前返回，必须一并迁移"
  - id: C08
    category: compatibility
    choice: "随包资产生成步骤涉及的脚本（build-bundled-assets.mjs、build-asset-manifest.mjs）以 dirname(fileURLToPath(import.meta.url)) 定位脚本目录（与同目录 bump-version.mjs 一致），不使用 Node.js 20.11 起才有的 import.meta.dirname / import.meta.filename；普通构建在 package.json 声明的最低版本 Node.js 18 上可运行"
    reason: "proposal-r1 F5：清单脚本成为每次构建的必经步骤后，现有 import.meta.dirname 会让 Node.js 18 上的普通构建失败"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：Node.js 18 上的普通构建实跑——本机存在 Node.js 18 可执行文件（经环境变量 OPENLOGOS_NODE18_BIN 指定）时执行，否则写显式 skip；任何环境都执行的静态检查保证生成步骤脚本不使用 import.meta.dirname / import.meta.filename（C08）。构建依赖 bash 执行插件技能生成脚本，与既有 UT-S42-17 相同
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S08
    reason: "构建后插件技能副本与随包清单一致的校验用例写入 S08 测试规格"
  - id: S09
    reason: "openlogos merge 输出合并目标清单与决策计数器对齐，S09 场景与测试规格新增异常分支与用例"
```

## 变更概述
**#31**：新增一个随包资产生成步骤，开发构建 `npm run build` 与测试编译（`npm test` 的全局准备）在编译后都调用它，重建全部插件技能副本并重算随包清单（C04）；本地直接写入，CI 与验收沙箱只校验、不一致即失败，漏提交不会被自动掩盖。清单生成器显式区分仓库源与打包暂存副本（C07），脚本保持 Node.js 18 可运行（C08）。本次一次性刷新 8 个过期副本、补齐 2 个缺失副本，测试改为校验全部副本（C01）。

**#32**：`openlogos merge` 成功后给出从本次合并结果派生的规格提交清单（含撤回写回的目标、实际变化的项目元数据与原型产物）与一条 `git add -f` 提示，规范与 AI 指令文件第 5 步写明按清单强制入库，被 `.gitignore` 排除的新规格文件也会随规格提交入库（C02、C05）。决策计数器在合并准备阶段算好，与资源索引同一份字节、随 `SPEC_MERGED` 同批原子落盘，只升不降（C06）。本仓一次性补齐计数器（13→17）与 D03、D05、D13、D14、S41～S46 共 10 份未入库文件。

升版 0.16.47 并部署到本机 test。
