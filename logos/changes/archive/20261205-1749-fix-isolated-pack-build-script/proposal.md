# 变更提案：fix-isolated-pack-build-script

> module: core | created: 2026-12-06

## 变更原因
全量回归中 **ST-S08-41**（`cli/test/s08-gitignore-sync.test.ts:229`「存量项目升级 sync 补齐事后检查接线」）一直失败。2026-12-06 单独执行该用例复现：

```
Error: ENOENT: no such file or directory, lstat '<tmp>/candidate-source/scripts/build-plugin-skills.sh'
```

原因：用例要在一次性目录里搭一份隔离源码副本（`candidate-source/`），在副本上真实执行 `npm pack`（含 prepack）得到候选 tarball。副本只复制了 `cli/`（去掉生成目录）与 `skills`、`spec`、`plugin-opencode`、`plugin-codex`、`plugin`、`plugin-zcode`、`plugin-qoder`、`plugin-workbuddy`、`plugin-cursor` 九个仓库根目录。bundle-assets-and-decision-sync（Team #31，0.16.46，提交 64dfef60）把随包资产生成步骤 `cli/scripts/build-bundled-assets.mjs` 接进了 `npm run build`，该步骤要从仓库根复制 `scripts/build-plugin-skills.sh` 重建插件技能副本；prepack 调用 `npm run build`，而副本里没有仓库根 `scripts/`，于是 prepack 在第一步就以 ENOENT 退出。产品本身没有问题：真实仓库中的构建与 0.16.46 起每次本机部署都正常。

同一次排查发现 **ST-S19-15**（`cli/test/s19-release-0-14-1.test.ts`「隔离 prefix 真实 pack、安装、自检、previous 回滚与 current 恢复」）用同一套复制清单搭隔离副本（`createCandidateTarball`），单独执行同样报上面的 ENOENT（路径为 `openlogos-release-0-14-1-*/candidate-source/scripts/build-plugin-skills.sh`）。两条失败原因、修法完全相同，一并修复（决策 C02）。

本仓 prod 已开启发布级验收门禁（`require_release_pass`），`openlogos verify --release` 要求全量回归通过；这两条不修，正式发布（npm / GitHub Release / 官网）无法过门。用户 2026-12-06 决定先单独立案修复，正式发布另行立案。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 两条用例各自内联了一份相同的隔离副本搭建代码（生成目录排除集合 + 九个仓库根目录清单 + `node_modules` 符号链接）。把这段代码收拢为测试侧共用函数，清单补上 `scripts/build-plugin-skills.sh`，两条用例都改为调用它；不新建测试文件之外的机制。
  - 随包资产生成步骤的「仓库根输入」是已定的设计（功能规格 §2.127.4：唯一生成步骤，开发构建与测试编译都调用它），不改它。
- 为什么不能更小：只在 ST-S08-41 里补复制一个文件，ST-S19-15 照样失败，全量回归仍不绿；两处各补一行会让两份清单继续各自漂移，下次构建步骤再读一个新的仓库根文件时又会两处一起坏。
- 本提案主动砍掉的：
  - 不改 `cli/scripts/build-bundled-assets.mjs`（例如缺脚本时跳过插件技能重建）：那会削弱构建期的派生文件校验，且真实仓库里该文件一定存在。
  - 不改 prepack、`npm run build` 与随包清单，不升版、不部署（用户决定，C01）。
  - 不新增「扫描构建脚本读取了哪些仓库根路径」的守护用例：只修实际暴露的两条失败，共用函数已消除两份清单的漂移。
  - 不普查其他用 `--ignore-scripts` 打包的用例（`cursor-adapter`、`workbuddy-adapter`、`s19-release-local-candidate`）：它们不执行 prepack，不受影响。

## 变更类型
代码级（测试侧隔离副本对齐 0.16.46 起的构建输入；产品行为不变。同时以 delta 在两条用例的规格行中写明隔离副本须含构建步骤读取的仓库根输入，使它们进入本提案的变更测试集合）

## 变更范围
- 影响的需求文档：无
- 影响的功能规格：无
- 影响的业务场景：无
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的测试规格：
  - `logos/resources/test/core-S08-test-cases.md`「sync 托管区块重渲染与事后检查接线测试用例」：ST-S08-41 行补写候选 tarball 的来源（隔离副本真实 `npm pack`，副本含 prepack 与随包资产生成步骤读取的仓库根输入，含 `scripts/build-plugin-skills.sh`），其余断言不变；
  - `logos/resources/test/core-S19-test-cases.md`「S19 OpenLogos 0.14.1 本地全局 patch 候选测试用例」：ST-S19-15 行的前置条件补写同一条，其余不变。
- 影响的代码（仅测试）：
  - `cli/test/` 下新增共用的隔离候选源码副本搭建函数（不 import vitest），复制清单在原九个目录之外加入 `scripts/build-plugin-skills.sh`；
  - `cli/test/s08-gitignore-sync.test.ts`（ST-S08-41）与 `cli/test/s19-release-0-14-1.test.ts`（`createCandidateTarball`，ST-S19-15）改为调用该函数，各自的断言不变。

## 部署影响
- 是否需要部署：否
- 部署原因：用户 2026-12-06 明确「这次不部署」：只改仓库内的测试代码与两条测试规格行，随包分发的 CLI、规范与技能都不变；不升版，0.16.51 留给后续正式发布
- 影响环境：无
- 是否涉及数据迁移：否
- 是否需要回滚预案：否
- 是否需要 smoke：否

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
    reason: "不改结果文件、验收历史、账本与配置格式；只改测试代码与两条测试规格行"
  compatibility:
    status: none
    reason: "产品行为不变：CLI、构建脚本、prepack、随包资产与技能都不改"
  security_privacy:
    status: none
    reason: "不新增网络访问与凭据；隔离副本仍只写一次性目录"
  public_release:
    status: none
    reason: "不升版、不部署、不发布；本提案的目的之一是让后续 verify --release 能够通过，正式发布另行立案"
  external_commitment:
    status: none
    reason: "不涉及对外承诺"
decisions:
  - id: C01
    category: deployment
    source: user
    choice: "这次不部署：不升版、不写部署方案与安装态 smoke，tasks.md 不含 [deploy] 段"
    reason: "用户 2026-12-06 选择「这次不部署」：只改测试，CLI 不变；0.16.51 留给正式发布"
unresolved: []
defaults:
  - id: C02
    category: acceptance
    choice: "ST-S19-15 与 ST-S08-41 一并修复"
    reason: "两条用同一套复制清单搭隔离副本，单独执行均报 candidate-source/scripts/build-plugin-skills.sh 的 ENOENT；只修一条全量回归仍不绿，verify --release 仍过不了门"
  - id: C03
    category: acceptance
    choice: "隔离副本搭建收拢为 cli/test/ 下一个共用函数，复制清单在原九个仓库根目录外加入 scripts/build-plugin-skills.sh；两条用例的断言与 evidence 不变"
    reason: "消除两份清单各自漂移；只复制构建实际读取的那一个脚本，不整体复制仓库根 scripts/（其中含大量 smoke runner，与打包无关）"
  - id: C04
    category: acceptance
    choice: "以 ST-S08-41、ST-S19-15 在实际执行它们的运行中的逐项结果作为验收证据：两条规格行经 delta 修改，进入本提案的变更测试集合，由提案级验收执行"
    reason: "简易档分层验收只执行本提案的 UT/ST 与主链路用例；修改规格行（不只改说明段）才能保证两条失败用例被实际执行"
```

## 验收标准
- 自动验收环境要求：无（两条用例需要本机 `npm` 与网络无关的本地 `npm pack` / `npm install`，与修复前相同）
- 平台限定用例：无
- 需要人参与的验收：无
- 原失败用例的逐项证据：ST-S08-41 与 ST-S19-15 在提案级验收中实际执行且通过；`cli/test/s08-gitignore-sync.test.ts` 与 `cli/test/s19-release-0-14-1.test.ts` 文件内其余用例同样通过。

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: "S08"
    reason: "ST-S08-41 的规格行与测试实现修改"
  - id: "S19"
    reason: "ST-S19-15 的规格行与测试实现修改"
```

## 变更概述
修复全量回归中一直失败的 ST-S08-41，以及同一原因失败的 ST-S19-15，使后续 `openlogos verify --release` 能够通过。不改产品行为：

- **原因**：两条用例在隔离副本上真实 `npm pack`，0.16.46 起 prepack 经 `npm run build` 调用随包资产生成步骤，要从仓库根读取 `scripts/build-plugin-skills.sh`，而隔离副本没有复制它。
- **修法**：把两条用例重复的隔离副本搭建代码收拢为 `cli/test/` 下一个共用函数，复制清单加入 `scripts/build-plugin-skills.sh`；两条用例的断言不变。
- **规格**：以 delta 在两条用例的规格行补写候选 tarball 的来源与隔离副本须含的构建输入。
- **不部署**：不升版、不部署、不跑 smoke（用户决定）。
