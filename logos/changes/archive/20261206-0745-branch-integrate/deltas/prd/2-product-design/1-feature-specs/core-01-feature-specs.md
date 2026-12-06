## ADDED — 2.131 把分支合入当前分支（branch-integrate）

> 来源：Team 需求池 openlogos #34 第 2 项（提案决策 C02～C10；proposal-r1～r4 处置）。规则权威见 `spec/branch-sync.md` §12；机器契约见 `spec/cli-json-output.md`「`openlogos branch integrate --format json`」；场景见 `core-S44-branch-sync-generated-files.md`「把分支合入当前分支（branch-integrate）」。

### 2.131.1 背景

- RunLogos Team 改为按版本发布（runlogos 仓库 `logos/resources/reference/team-versioned-release-discussion.md`）。执行机从主分支拉出 `release/<版本号>`，按归档时间从早到晚，逐个合入研发勾选的已归档提案分支。真正的冲突退回负责研发。
- 既有 `openlogos branch sync`（§2.100）只定义「把主分支同步进提案分支」，清单内的生成文件一律取主分支版本。组装方向相反，直接用 `git merge` 时：
  - 验收报告与测试结果账本几乎每次都冲突；
  - 两边都推进过的计数器可能被合成错误的值；
  - 执行机拿不到结构化的冲突结果；
  - 也看不出分支历史中是否夹带了别的提案、归档之后是否还有未验收的提交。
- OpenLogos CLI 开源，本能力是通用的分支合入，不依赖 Team。

### 2.131.2 命令与用户可见行为

- 新增 `openlogos branch integrate <ref> [--expect-proposal <slug>]... [--abort-on-conflict] [--format json]`。在目标分支（当前 HEAD，通常是版本分支）上，把来源分支 `<ref>` 合入。
- `<ref>` 必填，不读 `branch_sync.base_branch`，也不读远端默认分支。
- 结果有三种：
  - 「已合入」：退出码 0，完成合并提交或快进；
  - 「已是最新」：退出码 0，零改动；
  - 「仍有冲突」：退出码 2，列出剩余冲突的路径、类别与原因，不给内容。
- 前置条件、模块事务锁与恢复门、未入库文件的占用检查、中途失败回退，与 `branch sync` 相同，错误码也相同。
- JSON 结果给出来源与目标、引入的已归档提案、被处置的生成文件、登记表状态与计数器、剩余冲突、被清除的标记与是否已中止。

### 2.131.3 来源检查

发起合并之前只读 git，任一不满足即以 `BRANCH_SOURCE_NOT_INTEGRABLE` 拒绝，零改动：

| 原因 | 何时 |
|---|---|
| `active-proposal` | 来源分支中有未归档的提案目录 |
| `no-archived-proposal` | 来源分支没有引入任何已归档提案 |
| `unexpected-proposal` | 给出名单时，引入了名单外的提案（例如被移出版本的提案随返修分支的历史回来） |
| `missing-expected-proposal` | 给出名单时，名单中的提案既不在目标分支已归档，也不由本次引入 |
| `unverified-tail` | 最后一个引入提案的归档提交之后，来源分支还有任何改动 |

- 「归档提交」是首次添加该提案归档目录的提交，事后编辑归档文档不推进它。
- 目标分支已包含来源分支时，只核对名单中的提案是否都已在目标分支归档，全部到位才返回「已是最新」。

### 2.131.4 生成文件与登记表

- 处置清单与 `branch sync` 相同（验收报告、模块验收报告、测试结果账本、配置的回归与增量结果、`branch_sync.replace_paths`）。处置改为三方：
  - 只有来源分支改过的，照常合入，例如来源提案新增的模块验收报告；
  - 两边都改且不同时，取目标分支版本。
- 版本的结论以发布级验收报告 `logos/resources/verify/release/acceptance-report.md` 为准；测试结果账本由发布级验收整份覆盖。
- 登记表沿用三方条目合并：以目标分支为底稿，计数器取较大者，两个提案取了同一编号而内容不同时报冲突，交给负责研发处理。

### 2.131.5 冲突、中止与标记

- 默认保留合并现场，由调用方解决后提交或放弃。目标分支上未归档提案的验收与交付标记被清除。
- 带 `--abort-on-conflict` 时，收集完冲突立即中止，工作区、索引与分支指向回到合入前，标记一律不动，结果带 `aborted: true`。执行机无人值守时用这一方式，把版本分支留在干净状态再退回提案。

### 2.131.6 调用约定（规范写明，CLI 不执行）

- **退回后的返修**：负责研发在原提案分支上新建修正提案，用 `openlogos branch sync --base release/<版本号>` 同步并解决冲突，通过修正提案的提案级验收，归档、提交、推送并报告修正提案名。执行机再次合入时，名单同时给出原提案与修正提案。
- **版本分支合回主分支**：不使用本命令。固定已部署且生产冒烟通过的提交 S：
  1. 主分支 HEAD 必须等于 S 或是 S 的祖先，否则停止、不打标签，交回版本流程；
  2. 执行 `git merge --ff-only S`；
  3. 核对 HEAD 等于 S；
  4. 版本标签打在 S 上。

### 2.131.7 不变的部分与不在范围内

- `branch sync` 与 `branch status` 的行为、输出与退出码不变（用法提示多列出 `integrate`）。不新增配置项。
- 不做一次合入多个分支、合入后重新生成报告、登记表之外的编号碰撞检测、拉分支、推送、拉取、打标签与合回主分支命令。

### 2.131.8 实现与测试位置

- 代码：`cli/src/lib/branch-sync.ts`（`runBranchIntegrate`，与 `runBranchSync` 共用前置检查、锁、占用检查、登记表合并、标记清除、冲突收集与失败回退；新增来源检查、三方清单处置与中止）；`cli/src/commands/branch.ts`（子命令、参数与输出）；`cli/src/i18n/` 中 zh/en 文案。
- 测试：`core-S44-test-cases.md`「五、分支合入测试（branch-integrate）」UT-S44-29～42、ST-S44-06～09；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.51 分支合入安装态 smoke（SMOKE-core-466～467）」。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.51 本机测试环境发布（branch-integrate）」。
