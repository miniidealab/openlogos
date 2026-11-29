# 零回归基线（golden）

`prechange-baseline.json` 是 **add-markdown-create-whole-file-protocol 实现落地之前**的实测输出，
用于 UT-S39-80 / UT-S39-81 / UT-S39-82 / UT-S35-184 / UT-S35-187 的零回归举证。

## 为什么必须是落盘基线

改动前基线**不能在运行时由待测的新版实现生成**。把当前 merge 输出与同一版本的 composer 相比，
两侧同步改变输出时断言仍然通过——那证明的是「实现与自己一致」，不是「与改动前逐字相同」。
同理，只检查「当前检查项 id 互不重复」「当前违规码集合含某个旧码」也不构成集合零改动的证明：
新增一个名称不同的检查项或违规码仍满足全部断言。

## 生成方式（可追溯，一次性）

基线取自 `git HEAD`（提交 `06f7656`，本次实现的**父提交**状态）的编译产物：

1. `git archive HEAD cli spec` 导出变更前源码到一次性目录（新增的
   `whole-file-marker.ts` / `added-anchor-outcome.ts` 在该状态下不存在，5 个被改文件均为改动前版本）；
2. 在该目录用同一套 `tsconfig.json` 执行 `npx tsc` 得到**变更前** `dist`；
3. 以 `regression-fixtures.json` 为输入，调用变更前的 `composeOpenLogosMarkdown`、
   `validateAndStripNonMarkdownDelta` 与 `runChangeLint`，把输出原样写入本文件。

`regression-fixtures.json` 是夹具的**唯一定义点**：生成脚本与测试读同一份，保证基线与断言
比较的是同一输入。改夹具必须同批重生成基线，否则比较的就不是同一件事。

## 反证（确认断言会失败）

- 令 composer 的 ADDED 段尾多一个空行 → UT-S39-80、UT-S39-82、UT-S35-184 变红。
- 向 `CHANGE_LINT_VIOLATION_CODES` 加一个成员 → UT-S35-187 变红。

## 何时可以更新

只有当**有意**变更这些输出或集合时才重新生成，且必须连同变更理由一起评审。
日常实现改动不得为了让测试变绿而刷新基线。

---

# `prechange-lint-render.json`（fix-lint-violation-check-attribution）

**change-lint 呈现层修复落地之前**的实测输出，用于 UT-S35-190～UT-S35-195、ST-S35-35 的
零回归与「事故形态」举证。

## 内容

三份夹具形态（`l4-only` / `l4-and-l8` / `clean`，定义见 `../lint-render-fixture.ts`）各录：

| 键 | 内容 |
|---|---|
| `text` | 默认人类可读格式的真实进程 `status` / `stdout` / `stderr` |
| `json` | `--format json` 的 `status` 与 envelope 的 `data`（`timestamp` / `version` 与本刀无关，不入基线） |
| `checks` | 改动前 `runChangeLint` 返回的检查项集合（id / label / violations） |
| `_violation_codes` | 改动前 `CHANGE_LINT_VIOLATION_CODES` 成员序列（顶层键，非夹具） |

## 生成方式（可追溯，一次性）

本刀只改 `cli/src/lib/change-lint.ts` 与 `cli/src/commands/change-lint.ts`。基线在**动这两个文件之前**、
以工作树当时的 `dist`（等于 `git HEAD` 状态）录制：一次性 vitest 生成器用
`lint-render-fixture.ts` 构造三份夹具项目，spawn `dist/index.js` 跑两种格式并 `await import('../dist/lib/change-lint.js')`
取检查项与码集合，原样写入本文件；录完即删除生成器。

夹具构造代码由 `lint-render-fixture.ts` **单点提供**，基线与断言读同一份——否则「逐字节相同」
比较的不是同一件事。

## 基线所固定的事故形态（不是期望行为）

- `l4-only.text.stdout`：**L4 整行消失**，底部只剩 `FAIL（8/9，1 项违规）`，全文不含 code / path / fix_hint；
  同次 `✓ L8` 是**正确**行为（该输入在 L8 确实零违规）。
- `l4-and-l8.text.stdout`：两条同码违规**都被打在 L8 下**、L4 整行消失——`checkOfCode`（以 code 为
  唯一入参反推层号）的结构性反证：`checks` 明明记着 L4=1、L8=1。

## 反证（确认断言会失败）

- 把渲染归层改回「以 code 反推层号」（并放松 fail-loud）→ UT-S35-190、UT-S35-191、UT-S35-192、
  ST-S35-35 四条变红；三条零回归锚（193/194/195）保持绿，因为它们锁的是本刀不改的契约。

## 何时可以更新

同 `prechange-baseline.json`：只有**有意**变更这些输出或集合时才重新生成，且须连同理由一起评审。
日常实现改动不得为了让测试变绿而刷新基线。

---

# `s42-zero-regression-baseline.json`（environment-deploy）

**部署执行引入之前**（提交 `a04e9b1`，0.16.3）的实测输出，用于 UT-S42-16 的零回归举证：部署执行未启用的项目
（① 无登记表；② 有登记表但所有环境未配置 `deploy`、账本只有 `deploy-done` 写出的记录）上，
`deploy-done`、`smoke`（有 / 无活跃提案）、`status`、`env list`、`env show` 的 JSON 输出、退出码、
账本字节与提案目录文件。

## 生成方式（可追溯，一次性）

1. `git archive a04e9b1 cli spec skills plugin` 导出变更前源码到一次性目录，`cli/node_modules` 以符号链接复用；
2. 在该目录 `cli/` 下执行 `npx tsc` 得到**变更前** `dist`；
3. 执行 `node cli/test/golden/s42-zero-regression-fixture.mjs <变更前 dist/index.js> cli/test/golden/s42-zero-regression-baseline.json`。

`s42-zero-regression-fixture.mjs` 是夹具与规范化规则的唯一定义点：生成脚本与测试调用同一函数。
规范化只去掉随调用或构建变化的值（ISO 时间、UUID、临时目录路径、信封 `version` / `timestamp`、耗时、
64 位资产 / 载荷哈希），40 位 commit 按首次出现顺序编号（夹具固定 git 作者与提交时间）。

## 反证（确认断言会失败）

- 让部署执行未启用时 smoke 在无活跃提案下也写账本 → 账本由 2 行变 3 行，UT-S42-16 变红。
- 让环境视图在未启用时也输出 `previous_ref` / `deploy_mode` → `env list` / `status` 输出不一致，UT-S42-16 变红。

---

# `s41-gate-zero-regression-baseline.json`（environment-promotion-approval）

**晋级与审批门禁引入之前**（提交 `3596593`，0.16.4）的实测输出，用于 ST-S41-05 的零回归与旧读取方兼容举证：
未配置门禁的三种项目（① 无登记表；② 有登记表但无门、未配置 `deploy`；③ 已启用部署执行但无门）上，
`deploy-done`、`smoke`（有 / 无活跃提案）、`status`、`env list`、`env show` 的 JSON 输出、退出码、账本字节与
提案目录文件；以及 ④ 账本含 `kind=approval` 记录时 0.16.4 读取方的 `status` / `env list` / `env show` 输出
（审批记录计入 `corrupt_lines` 并跳过、不抛出，其余记录照常生效）。

## 生成方式（可追溯，一次性）

1. `git archive 3596593 cli spec skills plugin` 导出变更前源码到一次性目录，`cli/node_modules` 以符号链接复用；
2. 在该目录 `cli/` 下执行 `npx tsc` 得到**变更前** `dist`；
3. 执行 `node cli/test/golden/s41-gate-zero-regression-fixture.mjs <变更前 dist/index.js> cli/test/golden/s41-gate-zero-regression-baseline.json`。

`s41-gate-zero-regression-fixture.mjs` 是夹具与规范化规则的唯一定义点，规范化规则同 `s42-zero-regression-fixture.mjs`
（耗时字段规范化为字符串 `"<N>"`，保持输出可解析为 JSON）。

## 反证（确认断言会失败）

- 让未写门禁字段的环境也输出 `promote_from` / `require_approval` / `open_approvals` / `promotion` → ①～③ 的
  `env list` / `env show` / `status` 输出不一致，ST-S41-05 变红。
- 让 0.16.4 读取方接受审批记录（基线 ④ 的 `corrupt_lines` 不为 2）→ ST-S41-05 ② 断言变红。

---

# `s43-gate-zero-regression-baseline.json`（environment-promotion-approval 切片 2）

**审批门引入之前**（提交 `3596593`，0.16.4）的实测输出，用于 UT-S43-14 的零回归举证：未配置门禁的三种项目
（① 无登记表；② 有登记表但无门、未配置 `deploy`；③ 已启用部署执行但无门）上，`deploy`（版本通道
`--env prod --ref HEAD --channel version`）、`deploy-done`、`smoke`（有 / 无活跃提案）、`status`、`env list`、
`env show` 的 JSON 输出、退出码、账本字节与提案目录文件。

## 生成方式（可追溯，一次性）

与 `s41-gate-zero-regression-baseline.json` 相同的变更前 `dist`（`git archive 3596593 cli spec skills plugin` 后
`npx tsc`），执行 `node cli/test/golden/s43-gate-zero-regression-fixture.mjs <变更前 dist/index.js> cli/test/golden/s43-gate-zero-regression-baseline.json`。
`s43-gate-zero-regression-fixture.mjs` 是夹具与规范化规则的唯一定义点（规范化规则同 s41 夹具）。

## 反证（确认断言会失败）

- 让未配置门的环境的 deploy 记录或输出也带 `approval_id` / `promoted_from` / `promotion_override_reason` →
  ③ 的 `deploy` 输出与账本字节不一致，UT-S43-14 变红。

---


# `s43-release-gate-zero-regression-baseline.json`（release-gate-and-shared-coverage 切片 1）

**发布级验收门禁引入之前**（0.16.34，`cli/src` 最后一次提交 `27aa29e`）的实测输出，用于 UT-S43-22 的零回归举证：没有任何环境写
`require_release_pass` 的四种项目（`s43-gate-zero-regression-baseline.json` 的三种夹具，加上 ④ 已启用部署执行且 prod 只配置
`promote_from: staging` 与 `require_approval: true`）上，与上一基线相同的命令序列的 JSON 输出、退出码、账本字节与提案目录文件。

重新生成：以引入前的 CLI（本机全局安装的 0.16.34 即可）执行
`node cli/test/golden/s43-release-gate-zero-regression-fixture.mjs <变更前 dist/index.js 的绝对路径> cli/test/golden/s43-release-gate-zero-regression-baseline.json`。
入口必须是绝对路径（夹具在一次性目录中运行 CLI）。夹具定义在 `s43-release-gate-zero-regression-fixture.mjs`，执行与规范化复用
`s43-gate-zero-regression-fixture.mjs`。
# `s41-proposal-default-env-baseline.json`（proposal-default-environment）

**提案默认部署环境引入之前**（提交 `3ea21ff`，0.16.5）的实测输出，用于 ST-S41-06 ④ 的旧读取方兼容举证：
登记表顶层写有合法 `proposal_default_env: test`（prod 另配置 `deploy` 与晋级、审批门禁）时，`env check` 与
`env list` 的 JSON 输出与退出码。0.16.5 不认识该字段，两条命令各只多一条 `ENV_UNKNOWN_FIELD`（`field=proposal_default_env`），
退出码 0，其余输出照常。

## 生成方式（可追溯，一次性）

1. `git archive 3ea21ff cli spec skills plugin` 导出变更前源码到一次性目录，`cli/node_modules` 以符号链接复用；
2. 在该目录 `cli/` 下执行 `npx tsc` 得到**变更前** `dist`（`package.json` 版本 0.16.5）；
3. 执行 `node cli/test/golden/s41-proposal-default-env-fixture.mjs <变更前 dist/index.js> cli/test/golden/s41-proposal-default-env-baseline.json`。

`s41-proposal-default-env-fixture.mjs` 是夹具与规范化规则的唯一定义点。

## 反证（确认断言会失败）

- 让当前 CLI 对合法 `proposal_default_env` 仍报 `ENV_UNKNOWN_FIELD` → ST-S41-06 ④ 中「当前无该警告」断言变红。
- 让 0.16.5 基线的警告数不为 1 或退出码非 0 → ST-S41-06 ④ 的旧读取方断言变红。

---

# 跨平台补记：默认沙箱根占位（release-0-16-7 决策 C11）

`s42-zero-regression-baseline.json`、`s41-gate-zero-regression-baseline.json`、`s43-gate-zero-regression-baseline.json`
三份基线都是在 macOS 上录制的，smoke / verify JSON 的 `sandbox.root` 记成了平台默认沙箱根 `"/private/tmp"`。
Linux 上同一字段为 `os.tmpdir()`（通常是 `"/tmp"`），这是宿主环境事实，不是被测行为。0.16.7 公开发布的门 ②
（docker `node:20` 干净克隆）因此出现 ST-S41-05、ST-S41-06、UT-S42-16、UT-S43-14 四个误报。

补记方式（不以新版 CLI 重录）：

1. 三份夹具的 `normalizer` 增加一条规则：JSON 中 `"root"` 的值属于平台默认沙箱根（`/private/tmp`、`os.tmpdir()`
   及其 realpath）时替换为 `<SANDBOX_ROOT>`；显式配置的其他沙箱根原样保留。
2. 三份基线中原录得的 `"root": "/private/tmp"` 按同一规则替换为 `"root": "<SANDBOX_ROOT>"`（分别为 4、6、6 处），
   其余字节不变。这等于对原录制结果补做同一条规范化，基线仍是各自「引入前」CLI 的实测输出。

`s41-proposal-default-env-baseline.json` 不含该字段，不受影响。

---

# `s13-module-scope-disabled-baseline.json`（module-scoped-verify 切片 2）

**按模块限定 verify 范围引入之前**（提交 `abf55fd`，0.16.7）的实测输出，用于 UT-S13-104 与 ST-S13-30 的零回归举证：未启用模块范围的四个夹具——单模块项目、无任何 `paths` 的多模块项目、`paths` 均为 `[]` 的多模块项目（三者都配置了 `verify.modules`，记录型运行器让 core 的 UT-S01-01 失败），以及无 `paths` 多模块项目上的纯规格提案——在 `openlogos verify --format json` 下的 envelope、退出码、运行器调用日志与验收报告。

## 生成方式（可追溯，一次性）

1. `git archive abf55fd cli spec skills plugin` 导出变更前源码到一次性目录，`cli/node_modules` 以符号链接复用；
2. 在该目录 `cli/` 下执行 `npx tsc` 得到**变更前** `dist`；
3. 执行 `node cli/test/golden/s13-module-scope-fixture.mjs <变更前 dist/index.js> cli/test/golden/s13-module-scope-disabled-baseline.json`。

`s13-module-scope-fixture.mjs` 是夹具、记录型运行器与规范化规则的唯一定义点，生成脚本与测试调用同一函数。规范化只去掉随调用变化的值：ISO 时间、报告日期、临时目录路径、40 位提交号、耗时、信封 `version` / `timestamp`。

## 反证（确认断言会失败）

- 把启用条件改成「多模块即启用」（不看 `paths`）→ 这些夹具进入范围计算、输出 `scope` 并缩小 defined，UT-S13-104 变红（已实测）。
